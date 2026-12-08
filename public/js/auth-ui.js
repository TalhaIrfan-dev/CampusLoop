document.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll("[data-password-toggle]").forEach((button) => {
        button.addEventListener("click", () => {
            const input = document.getElementById(button.dataset.passwordToggle);
            if (!input) return;
            const showPassword = input.type === "password";
            input.type = showPassword ? "text" : "password";
            button.textContent = showPassword ? "Hide" : "Show";
            button.setAttribute("aria-label", showPassword ? "Hide password" : "Show password");
            button.setAttribute("aria-pressed", String(showPassword));
        });
    });

    const modal = document.getElementById("login-error-modal");
    const closeButton = document.getElementById("close-login-error");
    if (modal && closeButton) {
        // The error has already been rendered. Remove its query flag so refresh
        // does not reopen the same dialog.
        const currentUrl = new URL(window.location.href);
        currentUrl.searchParams.delete("error");
        window.history.replaceState(
            {},
            document.title,
            currentUrl.pathname + currentUrl.search + currentUrl.hash
        );
        const closeModal = () => {
            modal.remove();
            document.getElementById("login-password")?.focus();
        };
        closeButton.addEventListener("click", closeModal);
        modal.addEventListener("click", (event) => {
            if (event.target === modal) closeModal();
        });
        document.addEventListener("keydown", (event) => {
            if (event.key === "Escape") closeModal();
        });
        closeButton.focus();
    }
});
