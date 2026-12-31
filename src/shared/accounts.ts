/** Comptes de l'outil : administrateur (tout) ou commercial (ses prospects et ses recherches) */
import { tr } from './i18n.js';

export const USER_ROLES = ['admin', 'sales'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const USER_ROLE_LABELS: Record<UserRole, string> = {
  admin: tr('Administrateur'),
  sales: tr('Commercial'),
};

/** Compte connecté (GET /api/auth/me) */
export interface CurrentUser {
  id: number;
  name: string;
  email: string;
  role: UserRole;
}

/** État de la connexion, lisible sans session (page de connexion) */
export interface AuthState {
  user: CurrentUser | null;
  /** Aucun compte et outil lancé en local : la page propose de créer le premier administrateur */
  setupAllowed: boolean;
}

/** Ligne de la page « Comptes » (admin) */
export interface AccountView extends CurrentUser {
  active: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  /** Prospects attribués au compte */
  leadCount: number;
}

/** Compte réduit, pour les listes « Assigné à » */
export interface AccountOption {
  id: number;
  name: string;
  role: UserRole;
  active: boolean;
}

/** Réponse d'une création ou d'une réinitialisation : le mot de passe généré n'est montré qu'une fois */
export interface AccountPasswordResult {
  account: AccountView;
  generatedPassword: string | null;
}
