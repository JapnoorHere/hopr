/** Turns the shapes of an icon into a component, so all of them share one small file. */
import type { Component } from "svelte";
import type { SVGAttributes } from "svelte/elements";
import IconShape from "./IconShape.svelte";

export type IconWeight = "regular" | "bold" | "fill";

export interface IconProps extends Omit<SVGAttributes<SVGSVGElement>, "children"> {
  size?: number | string;
  /** "bold" draws a heavier line; "fill" also fills the icons that have a solid version. */
  weight?: IconWeight;
  /** Drawn the other way round, left to right. */
  mirrored?: boolean;
}

export function icon(shape: string, solid = false): Component<IconProps> {
  const own: Record<PropertyKey, unknown> = { shape, solid };
  // The caller's props stay live: only the shape is added in front of them.
  const component = (anchor: Parameters<typeof IconShape>[0], props: IconProps) =>
    IconShape(
      anchor,
      new Proxy(props, {
        get: (target, key) => (key in own ? own[key] : Reflect.get(target, key)),
        has: (target, key) => key in own || key in target,
        ownKeys: (target) => [...Reflect.ownKeys(target), ...Object.keys(own)],
        getOwnPropertyDescriptor: (target, key) =>
          key in own
            ? { value: own[key as string], enumerable: true, configurable: true }
            : Reflect.getOwnPropertyDescriptor(target, key),
      }) as IconProps & { shape: string; solid: boolean },
    );
  return component as Component<IconProps>;
}
