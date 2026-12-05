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
    socket.on("chat:error", message => { status.textContent = message; });

    function addMessage(message) {
        if (list.querySelector('[data-message-id="' + message.message_id + '"]')) return;
        const article = document.createElement("article");
        article.className = "activity-row chat-message " + (Number(message.sender_user_id) === currentUserId ? "chat-message-own" : "chat-message-other");
        article.dataset.messageId = message.message_id;
        const body = document.createElement("div");
        body.className = "activity-text";
        const heading = document.createElement("strong");
        heading.textContent = Number(message.sender_user_id) === currentUserId ? "You" : message.sender_name;
        body.append(heading);
        if (message.message_type === "image" && message.image_url) {
            const link = document.createElement("a");
            link.href = message.image_url;
            link.target = "_blank";
            link.rel = "noopener";
            const image = document.createElement("img");
            image.src = message.image_url;
            image.alt = "Shared image";
            image.className = "chat-image";
            link.append(image);
            body.append(link);
        } else {
            const paragraph = document.createElement("p");
            paragraph.textContent = message.message_text;
            body.append(paragraph);
        }
        const time = document.createElement("small");
        time.textContent = new Date(message.created_at).toLocaleString();
        body.append(time);
        article.append(body);
        list.append(article);
        list.scrollTop = list.scrollHeight;
    }

    socket.on("message:new", message => {
        if (Number(message.conversation_id) !== conversationId) return;
        addMessage(message);
        if (Number(message.sender_user_id) !== currentUserId) socket.emit("conversation:read", conversationId);
    });

    imageInput.addEventListener("change", () => {
        uploadError.textContent = "";
        const file = imageInput.files && imageInput.files[0];
        if (!file) { preview.hidden = true; return; }
        if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
            uploadError.textContent = "Choose a JPG, PNG, or WEBP image up to 5 MB.";
            imageInput.value = "";
            preview.hidden = true;
            return;
        }
        previewImage.src = URL.createObjectURL(file);
        preview.hidden = false;
    });

    clearImage.addEventListener("click", () => {
        imageInput.value = "";
        previewImage.removeAttribute("src");
        preview.hidden = true;
        uploadError.textContent = "";
    });

    form.addEventListener("submit", async event => {
        event.preventDefault();
        uploadError.textContent = "";
        const messageText = input.value.trim();
        const imageFile = imageInput.files && imageInput.files[0];
        if (!messageText && !imageFile) return;

        const sendButton = form.querySelector('button[type="submit"]');
        sendButton.disabled = true;
        try {
            if (messageText) {
                const result = await new Promise(resolve => {
                    socket.emit("message:send", { conversationId, messageText }, resolve);
                });
                if (!result || !result.ok) throw new Error(result && result.error ? result.error : "Message could not be sent.");
                input.value = "";
            }
            if (imageFile) {
                const data = new FormData();
                data.append("image", imageFile);
                const response = await fetch("/messages/" + conversationId + "/images", { method: "POST", body: data });
                const result = await response.json();
                if (!response.ok || !result.ok) throw new Error(result.error || "Image could not be sent.");
                addMessage(result.message);
                imageInput.value = "";
                previewImage.removeAttribute("src");
                preview.hidden = true;
            }
        } catch (error) {
            uploadError.textContent = error.message;
        } finally {
            sendButton.disabled = false;
        }
    });

    list.scrollTop = list.scrollHeight;
})();