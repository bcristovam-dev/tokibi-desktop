export function createGroupTitleEditor(dialog: HTMLDialogElement, saveTitle: (key: string, title: string) => void) {
  const form = dialog.querySelector<HTMLFormElement>("#group-editor-form")!;
  const input = dialog.querySelector<HTMLInputElement>("#group-title-input")!;
  const remove = dialog.querySelector<HTMLButtonElement>("#group-editor-remove")!;
  const cancel = dialog.querySelector<HTMLButtonElement>("#group-editor-cancel")!;
  let editing: string | undefined;

  function settle(title: string): void {
    if (editing === undefined) return;
    saveTitle(editing, title);
    dialog.close();
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const title = input.value.trim();
    if (!title) {
      input.setCustomValidity("Digite um título para o grupo.");
      input.reportValidity();
      return;
    }
    settle(title);
  });
  input.addEventListener("input", () => input.setCustomValidity(""));
  remove.addEventListener("click", () => settle(""));
  cancel.addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => { editing = undefined; });

  return {
    open(key: string, title: string): void {
      if (dialog.open) return;
      editing = key;
      input.value = title;
      input.setCustomValidity("");
      remove.hidden = !title;
      dialog.showModal();
      input.focus();
      input.select();
    },
  };
}
