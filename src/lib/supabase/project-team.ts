import { supabase } from './client';

export interface ProjectTeamAccess {
  projectRole?: 'primary_client' | 'primary_contractor' | 'contractor' | 'observer' | 'verifier' | 'staff' | null;
  /** True only for non-client Observers whose financial access was restricted by the owner. */
  hideFinancials?: boolean;
  canInvite: boolean;
  primaryClient: boolean;
  primaryContractor: boolean;
  assignedContractor: boolean;
  canEditBoq: boolean;
  canInviteClient: boolean;
  canInviteContractor: boolean;
  canInviteAdditionalContractor?: boolean;
  hasClientInvitation: boolean;
  hasContractor: boolean;
  /** An accepted, identified primary contractor on THIS project. */
  hasPrimaryContractor: boolean;
  hasPendingContractor: boolean;
  contractorRequestStatus: 'open' | 'in_progress' | 'resolved' | 'closed' | null;
  canChangeRoles: boolean;
  needsPrimaryReview: boolean;
}

/** Project roles come from accepted database memberships, never account metadata. */
export async function fetchProjectTeamAccess(projectId: string): Promise<ProjectTeamAccess> {
  const { data, error } = await supabase.rpc('project_team_access', { p_project: projectId });
  if (error) throw error;
  if (!data || typeof data !== 'object') throw new Error('Project permissions unavailable');
  return {
    projectRole: ['primary_client', 'primary_contractor', 'contractor', 'observer', 'verifier', 'staff'].includes(data.project_role) ? data.project_role : null,
    hideFinancials: data.hide_financials === true,
    canInvite: data.can_invite === true,
    primaryClient: data.primary_client === true,
    primaryContractor: data.primary_contractor === true,
    assignedContractor: data.assigned_contractor === true,
    canEditBoq: data.can_edit_boq === true,
    canInviteClient: data.can_invite_client === true,
    canInviteContractor: data.can_invite_contractor === true,
    canInviteAdditionalContractor: data.can_invite_additional_contractor === true,
    hasClientInvitation: data.has_client_invitation === true,
    hasContractor: data.has_contractor === true,
    hasPrimaryContractor: data.has_primary_contractor === true,
    hasPendingContractor: data.has_pending_contractor === true,
    contractorRequestStatus: ['open', 'in_progress', 'resolved', 'closed'].includes(data.contractor_request_status) ? data.contractor_request_status : null,
    canChangeRoles: data.can_change_roles === true,
    needsPrimaryReview: data.needs_primary_review === true,
  };
}

export async function setProjectClient(viewerId: string): Promise<void> {
  const { error } = await supabase.rpc('set_project_client', { p_viewer: viewerId });
  if (error) throw error;
}
