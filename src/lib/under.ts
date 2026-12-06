/** What is under the pointer while something is dragged. Messages floating in the corner don't
 *  count: what is dropped on one lands on the page below it. */
export function elementUnder(x: number, y: number): Element | null {
  return document.elementsFromPoint(x, y).find((el) => !el.closest(".toaster")) ?? null;
}
