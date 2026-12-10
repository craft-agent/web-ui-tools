import { ToolError } from "../../errors"
import type { ImageMethod, ImageReadInput } from "../schemas"

/** The arguments that belong to one method alone, with that method; `tolerance` and the rest belong to both. */
const OWNER_OF: Readonly<Partial<Record<keyof ImageReadInput, ImageMethod>>> = {
  gap: "measure",
  min_contrast: "measure",
  center_tolerance: "measure",
  find: "text",
  languages: "text",
}

/** Refuses an argument given with a method it does not belong to, naming the argument and the method it belongs to. */
export function refuseForeignArguments(args: ImageReadInput): void {
  for (const [name, owner] of Object.entries(OWNER_OF)) {
    if (owner !== args.method && args[name as keyof ImageReadInput] !== undefined) {
      throw new ToolError(
        "invalid_argument",
        `${name} belongs to the ${owner} method and cannot be given with ${args.method}.`,
        { details: { argument: name, method: owner } },
      )
    }
  }
}
