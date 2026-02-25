const form = document.getElementById("uploadForm");
const spinner = document.getElementById("spinner");
const button = document.getElementById("uploadBtn");
const popup = document.getElementById("popup");

form.addEventListener("submit", async function (e) {
    e.preventDefault();

    const formData = new FormData(form);

    spinner.style.display = "block";
    button.disabled = true;

    try {
        const response = await fetch("/upload", {
            method: "POST",
            body: formData
        });

        const result = await response.text();

        spinner.style.display = "none";
        button.disabled = false;

        showPopup(result);

    } catch (error) {
        spinner.style.display = "none";
        button.disabled = false;
        showPopup("Something went wrong!");
    }
});

function showPopup(message) {
    popup.innerHTML = message;
    popup.classList.add("show");

    setTimeout(() => {
        popup.classList.remove("show");
    }, 5000);
}