import { describe, expect, it } from "vitest";
import { parseSshLine, words } from "./sshline";

describe("parseSshLine", () => {
  it("reads port, jump, user and address", () => {
    expect(parseSshLine("ssh -p 2222 -J bastion dev@10.0.3.4")).toEqual({
      host: "10.0.3.4",
      username: "dev",
      port: 2222,
      jump: "bastion",
    });
  });

  it("reads keys, glued values, agent forwarding and a command", () => {
    expect(parseSshLine('$ ssh -Ap2200 -i "~/my keys/id" -l ops web tail -f log')).toEqual({
      host: "web",
      username: "ops",
      port: 2200,
      identity: "~/my keys/id",
      forwardAgent: true,
      command: "tail -f log",
    });
  });

  it("reads -o options and options after the address", () => {
    expect(parseSshLine("ssh -o 'ProxyCommand=nc -x p %h %p' -o Port=23 dev@web -i k.pem")).toEqual(
      {
        host: "web",
        username: "dev",
        port: 23,
        proxyCommand: "nc -x p %h %p",
        identity: "k.pem",
      },
    );
  });

  it("takes the last of several jumps and skips forwards", () => {
    expect(parseSshLine("ssh -N -L 80:db:80 -J a,b@c:22 dev@web")?.jump).toBe("b@c:22");
  });

  it("is only for ssh commands", () => {
    expect(parseSshLine("dev@web")).toBeNull();
    expect(parseSshLine("ssh")).toBeNull();
    expect(parseSshLine("sshd -p 22 x")).toBeNull();
    expect(words(`a "b c" ''`)).toEqual(["a", "b c", ""]);
  });
});
