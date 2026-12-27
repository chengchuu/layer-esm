document
  .querySelectorAll<HTMLButtonElement>("[data-copy-code]")
  .forEach((button) => {
    const code = button.closest(".code-panel")!.querySelector("code")!;
    const status = document.createElement("span");
    status.className = "ms-auto";
    status.setAttribute("role", "status");
    button.before(status);
    let resetTimer: number;
    let latestRequest = 0;

    button.addEventListener("click", async () => {
      const request = ++latestRequest;
      let message = "Copied";
      try {
        await navigator.clipboard.writeText(code.textContent!);
      } catch {
        message = "Copy failed";
      }
      if (request !== latestRequest) return;
      status.textContent = message;
      window.clearTimeout(resetTimer);
      resetTimer = window.setTimeout(() => {
        status.textContent = "";
      }, 2000);
    });
  });
