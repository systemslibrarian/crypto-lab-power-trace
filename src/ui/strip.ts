import { el } from "./dom";

/** One cell of the exhibit strip: the id of the section it jumps to, and the exhibit's own short name. */
export interface StripItem {
  id: string;
  title: string;
}

/**
 * The exhibit strip: a jump menu with one numbered link per exhibit, the Challenge last.
 * The two-digit number is hidden from assistive technology, so each link is named by its title alone.
 */
export function exhibitStrip(items: StripItem[]): HTMLElement {
  return el("nav", { class: "exhibit-strip", "aria-label": "Exhibits" }, [
    el(
      "ol",
      { role: "list" },
      items.map((item, i) =>
        el("li", {}, [
          el("a", { class: "exhibit-strip-item", href: `#${item.id}` }, [
            el("span", { class: "exhibit-strip-num", "aria-hidden": "true" }, [String(i + 1).padStart(2, "0")]),
            ` ${item.title}`,
          ]),
        ]),
      ),
    ),
  ]);
}

/**
 * Mark the link of the exhibit being read with aria-current="true": the last exhibit whose top has passed a line
 * just under the sticky top bar, where a strip link lands it (scroll-margin-top in styles/main.css).
 */
export function markCurrentExhibit(strip: HTMLElement): void {
  const links = Array.from(strip.querySelectorAll<HTMLAnchorElement>("a.exhibit-strip-item"));
  const update = (): void => {
    const bar = document.querySelector(".cl-topbar");
    const line = (bar ? bar.getBoundingClientRect().bottom : 0) + 32;
    let current: HTMLAnchorElement | null = null;
    for (const link of links) {
      const target = document.getElementById(link.hash.slice(1));
      if (target && target.getBoundingClientRect().top <= line) current = link;
    }
    for (const link of links) {
      if (link === current) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    }
  };
  // Browsers fire scroll at most once per frame, so update needs no throttle.
  addEventListener("scroll", update, { passive: true });
  addEventListener("resize", update);
  addEventListener("hashchange", update);
  update();
}
