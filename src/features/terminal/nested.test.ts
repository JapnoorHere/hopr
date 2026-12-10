import { describe, expect, it } from "vitest";
import { isRoot, opensShell, shellPrompt } from "./nested";

const opens = (c: string) => !!opensShell(c);

describe("opensShell", () => {
  it("knows the ways into another shell", () => {
    for (const c of [
      "sudo su",
      "sudo su -",
      "su",
      "su - postgres",
      "sudo -i",
      "sudo -s",
      "sudo -u postgres -i",
      "sudo -iu postgres",
      "sudo -u postgres bash",
      "cd /srv && sudo su",
      "FOO=1 bash",
      "bash",
      "bash -l",
      "exec zsh",
      "/bin/bash",
      "ssh db-01",
      "ssh -p 2222 dev@10.0.0.4",
      "ssh dev@10.0.0.4 -p 2222",
      "docker exec -it web bash",
      "sudo docker compose exec web /bin/sh",
      "kubectl exec -it pod -- bash",
      "wsl",
    ])
      expect(opens(c), c).toBe(true);
  });

  it("leaves commands that only run something alone", () => {
    for (const c of [
      "",
      "sudo",
      "sudo systemctl restart nginx",
      "sudo -u postgres psql",
      "su -c whoami",
      "su postgres -c 'ls'",
      "bash deploy.sh",
      "bash -c 'ls'",
      "sh -xc ls",
      "ssh db-01 uptime",
      "ssh -N -L 8080:localhost:80 db-01",
      "docker exec web ls",
      "docker exec -it db mysql",
      "npm run build",
      "bash; ls",
      "curl -s https://get.example.com | bash",
      "bash &",
    ])
      expect(opens(c), c).toBe(false);
  });

  it("knows which ones it can hook into", () => {
    expect(opensShell("docker exec -it web sh")?.hook).toBe(false);
    expect(opensShell("docker exec -it web bash")?.hook).toBe(true);
    expect(opensShell("sudo su")?.hook).toBe(true);
  });
});

describe("shellPrompt", () => {
  it("sees a full prompt anywhere, and a short one only when a shell was opened", () => {
    expect(shellPrompt("root@ip-10-90-0-165:/home/dev# ", false)).toEqual({ root: true });
    expect(shellPrompt("[root@db ~]# ", false)).toEqual({ root: true });
    expect(shellPrompt("(venv) dev@web-01:~/app$ ", false)).toEqual({ root: false });
    expect(shellPrompt("bash-5.2$ ", false)).toBeNull();
    expect(shellPrompt("bash-5.2$ ", true)).toEqual({ root: false });
    expect(shellPrompt("# ", true)).toEqual({ root: true });
    expect(shellPrompt("/app # ", true)).toEqual({ root: true });
    expect(shellPrompt("bash-5.2# ", true)).toEqual({ root: true });
    expect(shellPrompt("PS C:\\Users\\dev> ", true)).toEqual({ root: false });
  });

  it("isn't fooled by questions, progress and other programs", () => {
    for (const line of [
      "[sudo] password for dev: ",
      "Password: ",
      "Downloading 45% ",
      "######## ",
      "mysql> ",
      ">>> ",
      "Continue? [y/N] ",
      "",
      "root@db:~# rm -rf",
    ])
      expect(shellPrompt(line, true), line).toBeNull();
  });

  it("calls only root's prompt root", () => {
    expect(isRoot("root@db:~$ ")).toBe(false);
    expect(isRoot("switch-01# ")).toBe(false);
    expect(isRoot("bash-5.2# ")).toBe(false);
  });
});
