import { realpathSync } from "node:fs"
import { pathToFileURL } from "node:url"
import { driverReplySchema, driverRequestSchema, replyText } from "../core/page/protocol"
import { firstLine, runFailureLine } from "./failure"
import { runDriver, type DriverDeps } from "./run"

/** What the program reads and writes; a test supplies its own. */
export type MainIo = { stdin: string; deps?: Partial<DriverDeps> }

/** What the program did: the exit code, and what goes to standard output and standard error. */
export type MainResult = { code: number; stdout: string; stderr: string }

/** The exit code of a run that failed. */
const EXIT_FAILED = 1
/** The exit code of a request this driver does not read. */
const EXIT_UNREAD = 2
/** The exit codes of a program ended by a signal, as a shell reports them. */
const SIGNAL_EXIT = { SIGTERM: 143, SIGINT: 130 } as const

function failure(code: number, message: string): MainResult {
  return { code, stdout: "", stderr: `${replyText(firstLine(`driver: ${message}`))}\n` }
}

/** The failure of a request that is not one this driver reads. */
function unread(reason: string): MainResult {
  return failure(EXIT_UNREAD, `the request is not one this driver reads: ${reason}`)
}

/** Runs the program on one request text: the exit code, and what goes to standard output and standard error. */
export async function runMain(io: MainIo): Promise<MainResult> {
  let json: unknown
  try {
    json = JSON.parse(io.stdin)
  } catch {
    return unread("it is not JSON.")
  }
  const checked = driverRequestSchema.safeParse(json)
  if (!checked.success) {
    const [issue] = checked.error.issues
    const where = issue.path.length === 0 ? "" : `${issue.path.map(String).join(".")}: `
    return unread(`${where}${issue.message}`)
  }
  let reply: unknown
  try {
    reply = await runDriver(checked.data, io.deps)
  } catch (error) {
    return failure(EXIT_FAILED, runFailureLine(error))
  }
  const written = driverReplySchema.safeParse(reply)
  if (!written.success) return failure(EXIT_FAILED, "the reply was not well formed.")
  return { code: 0, stdout: `${JSON.stringify(written.data)}\n`, stderr: "" }
}

/** Standard input read to its end as UTF-8; a terminal has nothing to read, so it counts as empty. */
async function readStdin(): Promise<string> {
  if (process.stdin.isTTY) return ""
  const chunks: Buffer[] = []
  for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk))
  return Buffer.concat(chunks).toString("utf8")
}

/** Whether this module is the program that was started, not one that was imported. */
function isEntry(): boolean {
  const entry = process.argv[1]
  if (entry === undefined) return false
  try {
    return import.meta.url === pathToFileURL(realpathSync(entry)).href
  } catch {
    return false
  }
}

async function main(): Promise<void> {
  // The browser ends with the driver: the library drives it over a pipe.
  for (const [signal, code] of Object.entries(SIGNAL_EXIT)) process.once(signal, () => process.exit(code))
  const { code, stdout, stderr } = await runMain({ stdin: await readStdin() })
  process.exitCode = code
  // Nothing may keep the program from ending once the answer is out.
  process.stdout.write(stdout, () => process.stderr.write(stderr, () => process.exit()))
}

if (isEntry()) {
  main().catch((error: unknown) => {
    process.stderr.write(failure(EXIT_FAILED, runFailureLine(error)).stderr, () => process.exit(EXIT_FAILED))
  })
}
