import { DRIVER_PROTOCOL, type DriverLoad, type DriverRequest } from "../core/page/protocol"

/** The page every test load goes to, unless it says otherwise. */
export const PAGE_URL = "http://localhost:3000/"

/** A load of `PAGE_URL` with nothing asked of it, changed by the overrides. */
export function driverLoad(overrides: Partial<DriverLoad> = {}): DriverLoad {
  return {
    id: "home",
    url: PAGE_URL,
    viewport: { width: 1280, height: 800 },
    color_scheme: "light",
    reduced_motion: false,
    touch: false,
    warm_up: false,
    steps: [],
    ...overrides,
  }
}

/** A request of one `driverLoad`, changed by the overrides. */
export function driverRequest(overrides: Partial<DriverRequest> = {}): DriverRequest {
  return {
    protocol: DRIVER_PROTOCOL,
    engine_dir: "/engine",
    scratch_dir: "/scratch",
    hosts: ["localhost"],
    page_timeout_ms: 30_000,
    deadline_ms: 600_000,
    sandbox: true,
    loads: [driverLoad()],
    ...overrides,
  }
}
