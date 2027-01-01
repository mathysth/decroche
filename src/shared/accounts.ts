/** Accounts of the tool: administrator (everything) or salesperson (their leads and their searches) */
import { tr } from './i18n.js';

export const USER_ROLES = ['admin', 'sales'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const USER_ROLE_LABELS: Record<UserRole, string> = {
  admin: tr('Administrator'),
  sales: tr('Salesperson'),
};

/** Signed-in account (GET /api/auth/me) */
export interface CurrentUser {
  id: number;
  name: string;
  email: string;
  role: UserRole;
}

/** Sign-in state, readable without a session (sign-in page) */
export interface AuthState {
  user: CurrentUser | null;
  /** No account and tool run locally: the page offers to create the first administrator */
  setupAllowed: boolean;
}

/** Row of the “Accounts” page (admin) */
export interface AccountView extends CurrentUser {
  active: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  /** Leads assigned to the account */
  leadCount: number;
}

/** Reduced account, for the “Assigned to” lists */
export interface AccountOption {
  id: number;
  name: string;
  role: UserRole;
  active: boolean;
}

/** Response to a creation or a reset: the generated password is shown only once */
export interface AccountPasswordResult {
  account: AccountView;
  generatedPassword: string | null;
}
