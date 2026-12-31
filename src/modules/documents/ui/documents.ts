/** Les documents et ce qu'on y fait. Un dossier est un client ; `null` : la racine, à toute l'équipe. */
import { ref, shallowRef } from 'vue';

import {
  api,
  ask,
  confirmAction,
  errorMessage,
  kept,
  quoted,
  toast,
  tr,
  useLoad,
  withColon,
} from '../../../sdk/ui';
import { MAX_BYTES, NAME_MAX, type StoredDocument } from '../shared/documents';

export const ROOT = '/modules/documents';
export const urlOf = ({ id }: StoredDocument): string => `/api${ROOT}/${id}/content`;
/** Où lire les documents d'un dossier, et où en ajouter */
export const folderUrl = (folder: number | null): string =>
  folder === null ? ROOT : `/leads/${folder}/modules/documents`;

export interface Folder {
  id: number;
  name: string;
}

export type View = 'grid' | 'list';
export const view = kept<View>('documents-view', (value) => (value === 'list' ? 'list' : 'grid'));

/** Le document qu'on est en train de glisser vers un dossier */
export const dragged = shallowRef<StoredDocument | null>(null);

export function useDocuments(root: string) {
  const { data, error, load } = useLoad(() => api.get<StoredDocument[]>(root));
  const busy = ref(false);
  /** Celui qui part en ce moment */
  const sending = ref<string | null>(null);

  /** Un par un : un fichier refusé n'empêche pas les autres d'arriver */
  async function add(files: readonly File[], folder: number | null): Promise<void> {
    if (busy.value || !files.length) return;
    busy.value = true;
    let added = 0;
    for (const file of files) {
      if (file.size > MAX_BYTES) {
        toast(tr('{name} dépasse 25 Mo.', { name: file.name }), 'danger');
        continue;
      }
      sending.value = file.name;
      try {
        await api.upload(
          `${folderUrl(folder)}?name=${encodeURIComponent(file.name.slice(-NAME_MAX))}`,
          file,
        );
        added += 1;
      } catch (e) {
        toast(`${withColon(file.name)} ${errorMessage(e)}`, 'danger');
      }
    }
    sending.value = null;
    if (added) {
      await load();
      toast(tr('{count} {count:document ajouté|documents ajoutés}', { count: added }));
    }
    busy.value = false;
  }

  async function change(
    action: () => Promise<unknown>,
    done: string,
    undo?: () => void,
  ): Promise<void> {
    if (busy.value) return;
    busy.value = true;
    try {
      await action();
      await load();
      toast(done, 'ok', undefined, undo && { label: tr('Annuler'), run: undo });
    } catch (e) {
      toast(errorMessage(e), 'danger');
    } finally {
      busy.value = false;
    }
  }

  async function rename(file: StoredDocument): Promise<void> {
    const name = (
      await ask({
        title: tr('Renommer le document'),
        confirmLabel: tr('Renommer'),
        input: { label: tr('Nom'), value: file.name, maxLength: NAME_MAX },
      })
    )?.trim();
    if (name && name !== file.name)
      await change(() => api.patch(`${ROOT}/${file.id}`, { name }), tr('Document renommé'));
  }

  async function move(file: StoredDocument, to: Folder | null): Promise<void> {
    if ((file.client?.id ?? null) === (to?.id ?? null)) return;
    await change(
      () => api.patch(`${ROOT}/${file.id}`, { client: to?.id ?? null }),
      tr('Déplacé dans {name}', { name: quoted(to?.name ?? tr('Documents')) }),
      () => void move({ ...file, client: to }, file.client),
    );
  }

  async function remove(file: StoredDocument): Promise<void> {
    const sure = await confirmAction({
      title: tr('Supprimer {name} ?', { name: quoted(file.name) }),
      message: tr('Le fichier est effacé pour de bon.'),
      confirmLabel: tr('Supprimer'),
      danger: true,
    });
    if (sure) await change(() => api.delete(`${ROOT}/${file.id}`), tr('Document supprimé'));
  }

  return { data, error, load, busy, sending, add, move, rename, remove };
}
