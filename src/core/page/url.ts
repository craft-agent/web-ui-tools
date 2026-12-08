import { cut } from "../describe"
import { ToolError } from "../errors"
import { PAGE_HOSTS_OPTION, normalizeHost, ruleHolds, type HostRule } from "./hosts"

/** The code point budget of a URL quoted in a message, including an ellipsis when cut. */
const MAX_URL_LENGTH = 200
const LOADABLE_PROTOCOLS: readonly string[] = ["http:", "https:"]

/** The URL of a page a call names, once it may be loaded: `http` or `https`, no user name or password, and a host inside the rule. Throws a ToolError otherwise. */
export function checkPageUrl(input: string, rule: HostRule): URL {
  let url: URL
  try {
    url = new URL(input)
  } catch {
    throw new ToolError(
      "invalid_argument",
      `"${cut(input, MAX_URL_LENGTH)}" is not a URL. Give a full address such as http://localhost:3000/.`,
    )
  }
  if (!LOADABLE_PROTOCOLS.includes(url.protocol)) {
    const scheme = url.protocol.slice(0, -1)
    const advice = scheme === "file" ? " A file is served on the local machine first, then loaded from there." : ""
    throw new ToolError(
      "invalid_argument",
      `A page is loaded over http or https, not ${cut(scheme, MAX_URL_LENGTH)}.${advice}`,
      {
        details: { scheme },
      },
    )
  }
  if (url.username !== "" || url.password !== "") {
    throw new ToolError(
      "invalid_argument",
      "A page's URL carries no user name or password: a page is loaded as an anonymous visitor gets it.",
    )
  }
  if (!ruleHolds(rule, url.hostname)) {
    const host = normalizeHost(url.hostname) ?? url.hostname
    throw new ToolError(
      "forbidden",
      `The host "${cut(host, MAX_URL_LENGTH)}" is not among the hosts the ${PAGE_HOSTS_OPTION} setting allows. A person adds it to the setting to allow it.`,
      { details: { reason: "host_not_allowed", host } },
    )
  }
  return url
}
