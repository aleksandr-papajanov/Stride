export function confirmAction({ title, description = '', label = 'Delete', run }) {
  const dialog = document.getElementById('confirm-action');
  if (dialog.open) return Promise.resolve(false);

  const form = dialog.querySelector('form');
  const buttons = [...form.querySelectorAll('button')];
  const error = dialog.querySelector('.confirm-error');
  dialog.querySelector('h2').textContent = title;
  dialog.querySelector('#confirm-description').textContent = description;
  form.querySelector('[value="confirm"]').textContent = label;
  error.textContent = '';
  dialog.returnValue = '';
  let busy = false;

  const preventCancel = (event) => {
    if (busy) event.preventDefault();
  };
  const submit = async (event) => {
    if (!run || event.submitter?.value !== 'confirm') return;
    event.preventDefault();
    if (busy) return;

    busy = true;
    buttons.forEach((button) => { button.disabled = true; });
    error.textContent = '';
    try {
      await run();
      dialog.close('confirm');
    } catch (failure) {
      error.textContent = failure.message;
    } finally {
      busy = false;
      buttons.forEach((button) => { button.disabled = false; });
    }
  };

  return new Promise((resolve) => {
    form.addEventListener('submit', submit);
    dialog.addEventListener('cancel', preventCancel);
    dialog.addEventListener('close', () => {
      form.removeEventListener('submit', submit);
      dialog.removeEventListener('cancel', preventCancel);
      resolve(dialog.returnValue === 'confirm');
    }, { once: true });
    dialog.showModal();
  });
}
