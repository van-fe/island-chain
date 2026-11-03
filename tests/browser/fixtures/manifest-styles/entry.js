const probe = document.createElement("div");
probe.className = "manifest-style-probe";
probe.dataset.manifestStylesProbe = "";
probe.textContent = "module executed";
document.body.append(probe);
const computed = getComputedStyle(probe);
window.__manifestStylesObserved = {
  color: computed.color,
  background: computed.backgroundColor,
  order: computed.getPropertyValue("--manifest-style-order").trim(),
  nativeRealmNode: probe instanceof HTMLElement,
};

export function mount() { probe.textContent = "manifest styles mounted"; }
export function unmount() { probe.remove(); }
