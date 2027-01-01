/** The files and what we do with them, for the page as well as for a client's tab */
import { ref, shallowRef } from 'vue';
import { core, t, useAsync } from 'decroche';

/** “grid” or “list”, the same choice everywhere for this person */
export const view = ref('grid');
let kept = null;
let me = null;
export async function setView(next) {
  view.value = next;
  const data = { userId: me.id, view: next };
  if (kept) await core.data.update({ collection: 'views', id: kept.id, data });
  else kept = await core.data.create({ collection: 'views', data });
}
async function readView() {
  me = await core.team.me();
  [kept = null] = await core.data.list({ collection: 'views', where: { userId: me.id } });
  if (kept) view.value = kept.view;
}

/** The file being dragged to a folder */
export const dragged = shallowRef(null);

/** `clientId`: only theirs. `then(files)`: what must be read along with them before showing them. */
export function useDocuments(clientId, then) {
  const { data, error, reload } = useAsync(async () => {
    const [files] = await Promise.all([core.files.list({ clientId }), me ? null : readView()]);
    await then?.(files);
    return files;
  });
  const busy = ref(false);
  /** The name of the one being uploaded */
  const sending = ref('');

  /** One by one: a file that is refused does not stop the others */
  async function add(files, folder) {
    if (busy.value || !files.length) return;
    busy.value = true;
    let count = 0;
    for (const file of files) {
      sending.value = file.name;
      try {
        await core.files.upload({ file, ...(folder && { clientId: folder }) });
        count += 1;
      } catch (failure) {
        core.ui.toast({
          text: t('{name} wasn’t added. {reason}', {
            name: file.name,
            reason: failure.message,
          }),
          tone: 'danger',
        });
      }
    }
    sending.value = '';
    if (count) {
      await reload();
      core.ui.toast({ text: t('{count} {count:document|documents} added', { count }) });
    }
    busy.value = false;
  }

  async function run(change) {
    busy.value = true;
    try {
      await change();
      await reload();
    } finally {
      busy.value = false;
    }
  }
  const attempt = (change) =>
    run(change).then(
      () => true,
      (failure) => {
        core.ui.toast({ text: failure.message, tone: 'danger' });
        return false;
      },
    );

  /** An error is read in the window that asks for the name */
  async function rename({ id }, name) {
    await run(() => core.files.update({ id, name }));
    core.ui.toast({ text: t('Document renamed') });
  }
  /** `to`: a client { id, name }, or null for the whole team */
  async function move(file, to) {
    const next = to?.id ?? null;
    if (busy.value || file.clientId === next) return;
    const place = (id) => attempt(() => core.files.update({ id: file.id, clientId: id }));
    if (!(await place(next))) return;
    const text = to
      ? t('Filed under {name}', { name: to.name })
      : t('Moved to the team’s documents');
    if (await core.ui.toast({ text, undo: true })) await place(file.clientId);
  }
  async function remove({ id, name }) {
    const sure = await core.ui.confirm({
      title: t('Delete “{name}”?', { name }),
      text: t('The file is deleted for good.'),
      yes: t('Delete'),
      danger: true,
    });
    if (sure && (await attempt(() => core.files.remove({ id }))))
      core.ui.toast({ text: t('Document deleted') });
  }

  return {
    files: data,
    error,
    reload,
    busy,
    sending,
    add,
    rename,
    move,
    remove,
    isAdmin: () => me?.role === 'admin',
  };
}
