export function invitation(hash) {
  return /^#[a-f0-9]{32}$/.test(hash) ? hash.slice(1) : "";
}

if (typeof document !== "undefined") {
  const render = () => {
    const code = invitation(location.hash);
    document.getElementById("code").textContent = code;
    document.getElementById("invite").hidden = !code;
    document.getElementById("missing").hidden = !!code;
  };
  render();
  window.addEventListener("hashchange", render);
}
