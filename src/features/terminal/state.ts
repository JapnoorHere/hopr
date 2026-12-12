import type { CloseReason, ErrorCode, SessionState } from "$lib/ipc";

/** How a state is shown as light (HOPSH_PLAN §1.3): live, busy, warn, down, idle. */
export type Tone = "live" | "busy" | "warn" | "down" | "idle";

const CLOSED: Record<CloseReason, { label: string; tone: Tone }> = {
  user_closed: { label: "Closed", tone: "idle" },
  remote_exited: { label: "Session ended", tone: "idle" },
  connection_lost: { label: "Connection lost", tone: "down" },
};

export function describeState(state: SessionState): { label: string; tone: Tone } {
  switch (state.kind) {
    case "connecting":
      return {
        label: state.total > 1 ? `Connecting (hop ${state.hop} of ${state.total})…` : "Connecting…",
        tone: "busy",
      };
    case "waking":
      return { label: "Waking the server…", tone: "busy" };
    case "handshaking":
      return { label: "Securing the connection…", tone: "busy" };
    case "opening_shell":
      return { label: "Opening a shell…", tone: "busy" };
    case "verifying_host_key":
      return state.prompt.changed
        ? { label: "The server's key changed: check before connecting", tone: "down" }
        : { label: "Verify the server's identity", tone: "warn" };
    case "prompting":
      return { label: state.prompt.title, tone: "warn" };
    case "authenticating":
      return { label: `Authenticating with ${state.method}…`, tone: "busy" };
    case "ready":
      return { label: "Connected", tone: "live" };
    case "reconnecting":
      return {
        label: `Reconnecting (attempt ${state.attempt} of ${state.maxAttempts})…`,
        tone: "warn",
      };
    case "closed":
      return CLOSED[state.reason];
    case "failed":
      return { label: state.error.message, tone: "down" };
  }
}

/** What to try after a failure, in one sentence ("" when the message says it all). */
export function nextStep(code: ErrorCode): string {
  switch (code) {
    case "connect_failed":
      return "Check the address and port, that the server is on, and whether you need a VPN.";
    case "timeout":
      return "The server didn't answer. It may be off, or a firewall or VPN is in the way.";
    case "auth_failed":
      return "Check the user name, and the password or key this server uses.";
    case "passphrase_required":
      return "The key is protected. Save its passphrase in Keys, or type it when asked.";
    case "disconnected":
      return "The server closed the connection. Its log usually says why.";
    default:
      return "";
  }
}

export function isBusy(state: SessionState): boolean {
  return (
    state.kind === "connecting" ||
    state.kind === "waking" ||
    state.kind === "handshaking" ||
    state.kind === "authenticating" ||
    state.kind === "opening_shell"
  );
}

/** Hopsh needs an answer before it can go on. */
export function asks(state: SessionState): boolean {
  return state.kind === "verifying_host_key" || state.kind === "prompting";
}
