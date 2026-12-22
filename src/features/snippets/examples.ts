/** Snippets offered while the library is empty. */
import type { SnippetInput } from "$lib/ipc";

const make = (name: string, description: string, body: string): SnippetInput => ({
  name,
  description,
  body,
  folder: "",
  tags: [],
  runMode: "paste_enter",
});

export const EXAMPLES: SnippetInput[] = [
  make(
    "What fills the disk",
    "The biggest folders under a path",
    "du -xh --max-depth=1 {{path:/var}} 2>/dev/null | sort -h | tail -15",
  ),
  make(
    "Follow a service log",
    "Live log of a systemd service",
    "journalctl -u {{service:nginx}} -f -n 100",
  ),
  make("Who uses a port", "The program listening on a port", "ss -ltnp | grep ':{{port:80}} '"),
  make(
    "Service control",
    "Status, restart or stop a service",
    "sudo systemctl {{action:status|restart|stop}} {{service:nginx}}",
  ),
];
