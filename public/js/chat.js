(function () {
    const root = document.querySelector("[data-chat]");
    if (!root || typeof io !== "function") return;

    const conversationId = Number(root.dataset.conversationId);
    const currentUserId = Number(root.dataset.userId);
    const list = document.getElementById("chat-messages");
    const form = document.getElementById("chat-form");
    const input = document.getElementById("chat-message");
    const status = document.getElementById("chat-connection-status");
    const imageInput = document.getElementById("chat-image");
    const preview = document.getElementById("chat-image-preview");
    const previewImage = document.getElementById("chat-image-preview-img");
    const clearImage = document.getElementById("chat-image-clear");
    const uploadError = document.getElementById("chat-upload-error");

    const socket = io();
    socket.on("connect", () => {
        status.textContent = "Connected";
        socket.emit("conversation:join", conversationId);
    });
    socket.on("disconnect", () => { status.textContent = "Reconnecting…"; });
    socket.on("chat:error", (message) => { status.textContent = message; });

    function addMessage(message) {
        const article = document.createElement("article");
        article.className = "activity-row chat-message " + (Number(message.sender_user_id) === currentUserId ? "chat-message-own" : "chat-message-other");
        const body = document.createElement("div");
        body.className = "activity-text";
        const heading = document.createElement("strong");
        heading.textContent = Number(message.sender_user_id) === currentUserId ? "You" : message.sender_name;
        if (message.message_type === "image" && message.image_url) {
            const link = document.createElement("a"); link.href = message.image_url; link.target = "_blank"; link.rel = "noopener";
            const img = document.createElement("img"); img.src = message.image_url; img.alt = "Shared image"; img.className = "chat-image"; link.append(img); body.append(link);
        } else {
            const paragraph = document.createElement("p"); paragraph.textContent = message.message_text; body.append(paragraph);
        }
        const time = document.createElement("small");
        time.textContent = new Date(message.created_at).toLocaleString();
        body.append(heading, time);
        article.append(body);
        article.dataset.messageId = message.message_id;
        list.append(article);
        list.scrollTop = list.scrollHeight;
    }

    socket.on("message:new", (message) => {
        if (Number(message.conversation_id) === conversationId &&
            !list.querySelector('[data-message-id="' + message.message_id + '"]')) {
            addMessage(message);
            if (Number(message.sender_user_id) !== currentUserId) {
                socket.emit("conversation:read", conversationId);
            }
        }
    });

    form.addEventListener("submit", (event) => {
        event.preventDefault();
        const messageText = input.value.trim();
        if (!messageText) return;
        socket.emit("message:send", { conversationId, messageText }, (result) => {
            if (result && result.ok) input.value = "";
            else status.textContent = result && result.error ? result.error : "Message could not be sent.";
        });
    });

    list.scrollTop = list.scrollHeight;
})();