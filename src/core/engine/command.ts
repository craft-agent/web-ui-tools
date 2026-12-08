/** Keeps a word of a command, such as a path with a space, one argument for a POSIX shell. */
function quote(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`
}

/** The command a person runs to install the engine into a state directory: the command line's name, `engine install`, and `--state-dir` with the directory, each word quoted for a POSIX shell. */
export function engineInstallCommand(cli: string, stateDir: string): string {
  return [quote(cli), "engine", "install", "--state-dir", quote(stateDir)].join(" ")
}
