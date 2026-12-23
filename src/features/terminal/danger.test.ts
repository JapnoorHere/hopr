import { describe, expect, it } from "vitest";
import { afterPrompt, danger } from "./danger";

describe("danger", () => {
  it.each([
    "rm -rf /var/www",
    "sudo rm -fr build",
    "rm -r --force x",
    "sudo -u www rm -rf cache",
    "cd /tmp && rm -rf *",
    "ls | xargs rm -rf",
    'bash -c "rm -rf /srv"',
    "ssh db-1 'sudo reboot'",
    "ssh db-1 reboot",
    "find . -name '*.log' -delete",
    "shutdown -h now",
    "/sbin/reboot",
    "systemctl stop nginx",
    "mkfs.ext4 /dev/sdb1",
    "dd if=x.iso of=/dev/sda",
    "echo x > /dev/sda",
    "DROP TABLE users;",
    "drop database shop",
    "TRUNCATE orders;",
    "delete from users;",
    "UPDATE users SET admin = 1",
    'psql -c "DROP TABLE users"',
    "mysql shop -e 'begin; delete from users'",
    "redis-cli FLUSHALL",
    "FLUSHALL",
    "git push --force",
    "git push -f origin main",
    "docker compose down -v",
    "docker system prune -af",
    "kubectl delete pod web",
    "terraform destroy",
    "Remove-Item C:\\data -Recurse -Force",
    "PGPASSWORD=x dropdb shop",
  ])("asks about %s", (line) => expect(danger(line)).toBeTruthy());

  it.each([
    "",
    "ls -la",
    "rm notes.txt",
    'echo "rm -rf /"',
    "grep -r 'drop table' .",
    "git commit -m 'rm -rf the cache; reboot'",
    "git push",
    "git push --force-with-lease",
    "delete from users where id = 1;",
    "update users set admin = 1 where id = 4",
    "psql -c 'select 1'",
    "systemctl status nginx",
    "systemctl restart nginx",
    "shutdown -c",
    "docker ps -a",
    "docker rm old",
    "kubectl get pods",
    "ls # rm -rf /",
    "man reboot",
    "fdisk -l",
    "cat rm",
    "constructor",
  ])("leaves %s alone", (line) => expect(danger(line)).toBeNull());

  it("reads the command behind a prompt", () => {
    expect(afterPrompt("root@db:~# rm -rf x")).toBe("rm -rf x");
    expect(afterPrompt("mysql> drop table x;")).toBe("drop table x;");
    expect(afterPrompt("dev@web:/srv$ echo a > b")).toBe("echo a > b");
    expect(afterPrompt("reboot")).toBe("reboot");
  });
});
