// Mirrors the role groups in the database (roles_admin(), roles_sales(), ...).
// The database is the authority; these are used only to show or hide UI.
export type Role =
  | "business_owner" | "business_admin" | "branch_manager"
  | "sales_manager" | "sales_executive" | "accountant" | "staff";

export const ROLE_LABELS: Record<Role, string> = {
  business_owner: "Business Owner",
  business_admin: "Business Admin",
  branch_manager: "Branch Manager",
  sales_manager: "Sales Manager",
  sales_executive: "Sales Executive",
  accountant: "Accountant",
  staff: "Staff",
};

const GROUPS = {
  admin: ["business_owner", "business_admin"],
  manage: ["business_owner", "business_admin", "branch_manager"],
  sales: ["business_owner", "business_admin", "branch_manager", "sales_manager", "sales_executive"],
  finance: ["business_owner", "business_admin", "branch_manager", "accountant"],
  billing: ["business_owner", "business_admin", "branch_manager", "sales_manager", "sales_executive", "accountant"],
  cancel: ["business_owner", "business_admin", "branch_manager", "sales_manager"],
} satisfies Record<string, Role[]>;

export type Capability = keyof typeof GROUPS;

export function can(role: Role | null | undefined, cap: Capability): boolean {
  return !!role && (GROUPS[cap] as Role[]).includes(role);
}
