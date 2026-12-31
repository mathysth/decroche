/** Les fichiers et ce qu'on y fait, pour la page comme pour l'onglet d'un client */
import { ref, shallowRef } from 'vue';
import { core, t, useAsync } from 'decroche';

/** « grid » ou « list », le même choix partout pour cette personne */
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

/** Le fichier qu'on est en train de glisser vers un dossier */
export const dragged = shallowRef(null);

/** `clientId` : seulement les siens. `then(files)` : ce qu'il faut lire avec eux avant de les montrer. */
export function useDocuments(clientId, then) {
  const { data, error, reload } = useAsync(async () => {
    const [files] = await Promise.all([core.files.list({ clientId }), me ? null : readView()]);
    await then?.(files);
    return files;
  });
  const busy = ref(false);
  /** Le nom de celui qui part en ce moment */
  const sending = ref('');

  /** Un par un : un fichier refusé n'empêche pas les autres d'arriver */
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
          text: t('{name} n’est pas ajouté. {reason}', {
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
      core.ui.toast({ text: t('{count} {count:document ajouté|documents ajoutés}', { count }) });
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

  /** Une erreur se lit dans la fenêtre qui demande le nom */
  async function rename({ id }, name) {
    await run(() => core.files.update({ id, name }));
    core.ui.toast({ text: t('Document renommé') });
  }
  /** `to` : un client { id, name }, ou null pour toute l'équipe */
  async function move(file, to) {
    const next = to?.id ?? null;
    if (busy.value || file.clientId === next) return;
    const place = (id) => attempt(() => core.files.update({ id: file.id, clientId: id }));
    if (!(await place(next))) return;
    const text = to
      ? t('Rangé chez {name}', { name: to.name })
      : t('Rangé dans les documents de l’équipe');
    if (await core.ui.toast({ text, undo: true })) await place(file.clientId);
  }
  async function remove({ id, name }) {
    const sure = await core.ui.confirm({
      title: t('Supprimer « {name} » ?', { name }),
      text: t('Le fichier est effacé pour de bon.'),
      yes: t('Supprimer'),
      danger: true,
    });
    if (sure && (await attempt(() => core.files.remove({ id }))))
      core.ui.toast({ text: t('Document supprimé') });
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
