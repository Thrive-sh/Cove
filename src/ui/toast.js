// src/ui/toast.js
// Notifikasi kecil di atas bilah alat (mis. "Dunia baru dibuat").
// Satu host DOM, pesan dibuat sebagai elemen teks (aman dari HTML injection).

export class Toast {
  constructor(root = document.body) {
    this.root = root;
    this.el = null;
    this.timers = new Set();
  }

  mount() {
    if (this.el) return this.el;
    const host = document.createElement("div");
    host.className = "toast-host";
    host.setAttribute("role", "status");
    host.setAttribute("aria-live", "polite");
    this.root.appendChild(host);
    this.el = host;
    return host;
  }

  show(message, duration = 2400) {
    this.mount();
    const node = document.createElement("div");
    node.className = "toast";
    node.textContent = message;
    this.el.appendChild(node);

    const timer = window.setTimeout(() => {
      node.style.transition = "opacity .25s ease, transform .25s ease";
      node.style.opacity = "0";
      node.style.transform = "translateY(6px)";
      window.setTimeout(() => node.remove(), 260);
      this.timers.delete(timer);
    }, duration);
    this.timers.add(timer);
    return node;
  }

  clear() {
    for (const t of this.timers) window.clearTimeout(t);
    this.timers.clear();
    if (this.el) this.el.textContent = "";
  }
}
