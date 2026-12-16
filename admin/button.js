import { el } from "../js/cms.js";

export function button(label, action, cls) {
  const b = el("button", label, cls);
  b.type = "button";
  b.onclick = async () => {
    try {
      await action();
    } catch (e) {
      const target = document.querySelector("#editor").open ? "#form-status" : "#notice";
      document.querySelector(target).textContent = e.message;
    }
  };
  return b;
}
