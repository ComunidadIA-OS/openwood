// OpenWood — sistema de toasts compartido (shadcn-style, pill con icono en círculo).
// Uso: showToast('Mensaje') · showToast('Mensaje', 'success' | 'info' | 'error' | 'warning')
// Para mensaje que aparece en la siguiente página: queueToast('Mensaje', 'success')
(function () {
  function ensureContainer() {
    let container = document.getElementById("toastContainer");
    if (!container) {
      container = document.createElement("div");
      container.id = "toastContainer";
      // Arriba centrado: cada toast tiene su propio ancho
      container.className =
        "fixed top-6 left-1/2 -translate-x-1/2 z-50 flex flex-col items-center gap-2 pointer-events-none";
      container.setAttribute("aria-live", "polite");
      document.body.appendChild(container);
    }
    return container;
  }

  // Icono dentro del círculo (peso bold pequeño para que case con el bullet)
  const ICONS = {
    success: '<i class="ph-bold ph-check text-success text-[11px]"></i>',
    info: '<i class="ph-bold ph-info text-foreground text-[11px]"></i>',
    error: '<i class="ph-bold ph-x text-destructive text-[11px]"></i>',
    warning: '<i class="ph-bold ph-warning text-warning-foreground text-[11px]"></i>',
  };

  // Color de fondo del círculo según tipo
  const CIRCLE_BG = {
    success: "bg-success/15",
    info: "bg-muted",
    error: "bg-destructive/15",
    warning: "bg-warning/30",
  };

  window.showToast = function (message, type = "success", duration = 3000) {
    const container = ensureContainer();
    const toast = document.createElement("div");
    toast.className =
      "pointer-events-auto inline-flex items-center gap-2.5 rounded-full border border-border bg-card shadow-md pl-1.5 pr-5 py-1.5 transition-all duration-200 ease-out opacity-0 -translate-y-3 w-fit max-w-[90vw]";
    toast.innerHTML = `
      <span class="inline-flex items-center justify-center w-6 h-6 rounded-full ${
        CIRCLE_BG[type] || CIRCLE_BG.success
      } shrink-0">
        ${ICONS[type] || ICONS.success}
      </span>
      <span class="text-sm font-medium text-foreground whitespace-nowrap overflow-hidden text-ellipsis">${message}</span>
    `;
    container.appendChild(toast);
    requestAnimationFrame(() => {
      toast.classList.remove("opacity-0", "-translate-y-3");
    });
    if (duration > 0) {
      setTimeout(() => {
        toast.classList.add("opacity-0", "-translate-y-3");
        setTimeout(() => toast.remove(), 200);
      }, duration);
    }
  };

  window.queueToast = function (message, type = "success") {
    sessionStorage.setItem("pendingToast", JSON.stringify({ message, type }));
  };

  document.addEventListener("DOMContentLoaded", function () {
    const pending = sessionStorage.getItem("pendingToast");
    if (pending) {
      try {
        const { message, type } = JSON.parse(pending);
        sessionStorage.removeItem("pendingToast");
        setTimeout(() => showToast(message, type), 100);
      } catch (e) {}
    }
  });
})();
