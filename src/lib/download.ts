import { commands, inTauri } from "$lib/ipc";
import { isWindows } from "$lib/platform";
import { toast } from "$lib/ui/toast.svelte";

/** Hand a text file to the user: Windows' web view downloads it, elsewhere Hopsh asks where to
 *  save it. True once it is saved. */
export async function saveText(name: string, text: string, type = "text/plain"): Promise<boolean> {
  if (inTauri && !isWindows) {
    const res = await commands.saveText(name, text);
    if (res.status === "ok") return res.data;
    toast.error(res.error.message);
    return false;
  }
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
  return true;
}
