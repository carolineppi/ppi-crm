import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createOrSyncJobFromBid, JobOverrides } from '@/lib/jobs/createJobFromBid';
import {
  allocateContractBidNumber,
  attachBidToContract,
  createContractRecord,
  findExistingContractorBidOnContract,
  findMatchingContracts,
  isConfirmedItbRecord,
  resolveContractWinLoss,
  syncContractSummary,
} from '@/lib/contracts/contractManager';

interface UpdatePayload {
  contractId?: string | null;
  matchedContractId?: string | null;
  matchedBidId?: string | null;
  createNewContract?: boolean;
  unlinkContract?: boolean;
  unlinkMatch?: boolean;
  newSticker?: string;
  matchedBidNumber?: string | null;
  linkToBidNumber?: string | null;
  unlinkFromGroup?: boolean;
  acceptRevisedDueDate?: boolean;
  revisedDueDate?: string | null;
  assignedEstimator?: string | null;
  assignedEstimatorId?: string | null;
  bidDueDate?: string | null;
  triageStatus?: string | null;
  estimatorStatus?: 'unassigned' | 'assigned' | 'declined' | 'in_progress' | 'quoted' | 'bid_submitted' | 'won' | 'lost' | 'no_bid' | null;
  estimatorNotes?: string | null;
  duplicateResolution?: string | null;
  filterStatus?: string | null;
  moveToDuplicates?: boolean;
  restoreFromDuplicates?: boolean;
  unmarkDuplicate?: boolean;
  keepEmail?: boolean;
  isHumanLabeled?: boolean;
  isGcWonPrime?: boolean;
  googleDriveFolderUrl?: string | null;
  projectName?: string | null;
  clientCompany?: string | null;
  clientName?: string | null;
  clientPhone?: string | null;
  projectAddressStreet?: string | null;
  projectAddressCity?: string | null;
  projectAddressState?: string | null;
  projectAddressZip?: string | null;
  scopeSummary?: string | null;
  bidDueTime?: string | null;
  wonConfirmedBy?: string | null;
  confirmCalendarReview?: boolean;
  unconfirmCalendarReview?: boolean;
  detachIncorrectContract?: boolean;
  jobOverrides?: JobOverrides;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { requireApiAuth } = await import('@/lib/auth/rbac');
  const { errorResponse } = await requireApiAuth(['admin', 'calendar_manager', 'estimator', 'pm']);
  if (errorResponse) return errorResponse;
  try {
    const { id } = await params;
    const supabase = createServerSupabaseClient();

    const { data, error } = await supabase
      .from('bid_requests')
      .select('*')
      .eq('id', id)
      .single();

    if (error || !data) {
      return NextResponse.json({ error: 'Bid request not found' }, { status: 404 });
    }

    return NextResponse.json({ bidRequest: data });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to fetch bid request' },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { requireApiAuth } = await import('@/lib/auth/rbac');
  const { ctx, errorResponse } = await requireApiAuth(['admin', 'calendar_manager', 'estimator']);
  if (errorResponse) return errorResponse;
  try {
    const { id } = await params;
    const body: UpdatePayload = await request.json();
    const supabase = createServerSupabaseClient();

    // 1. Fetch current record
    const { data: currentRecord, error: fetchError } = await supabase
      .from('bid_requests')
      .select('*')
      .eq('id', id)
      .single();

    if (fetchError || !currentRecord) {
      return NextResponse.json(
        { error: 'Bid request not found' },
        { status: 404 }
      );
    }

    const updates: Record<string, any> = {};

    if (body.detachIncorrectContract) {
      const nextRaw: Record<string, any> = {
        ...(currentRecord.raw_payload || {}),
        detached_incorrect_contract_at: new Date().toISOString(),
        detached_incorrect_contract_by:
          ctx.profile.full_name || ctx.user.email || 'Estimator',
        detached_from_contract_number: currentRecord.bid_number || null,
        detached_from_project_name: currentRecord.project_name || null,
      };
      delete nextRaw.calendar_confirmed_at;
      delete nextRaw.calendar_confirmed_by;
      delete nextRaw.assigned_estimator_name;
      delete nextRaw.dismissed_duplicate_at;

      updates.contract_id = null;
      updates.bid_number = null;
      updates.matched_bid_id = null;
      updates.matched_bid_number = null;
      updates.match_status = 'pending';
      updates.assigned_estimator_id = null;
      updates.estimator_status = 'unassigned';
      updates.triage_status = 'pending_triage';
      updates.is_flagged_duplicate = false;
      updates.raw_payload = nextRaw;
    }

    // 2. Handle Estimator Assignment Update
    if (body.assignedEstimator !== undefined) {
      if (body.assignedEstimatorId) {
        updates.assigned_estimator_id = body.assignedEstimatorId;
      }
      // Storing assigned estimator name in raw_payload (clear any prior refusal marker on reassignment)
      updates.raw_payload = {
        ...currentRecord.raw_payload,
        assigned_estimator_name: body.assignedEstimator,
        refused_by: null,
      };

      if (body.assignedEstimator === 'Not Bidding' || body.assignedEstimator === 'No Bid') {
        updates.estimator_status = 'no_bid';
        updates.assigned_estimator_id = null;
      } else {
        const preservedStatuses = new Set(['bid_submitted', 'quoted', 'won', 'lost']);
        if (!preservedStatuses.has(currentRecord.estimator_status || '')) {
          updates.estimator_status = body.assignedEstimator ? 'assigned' : 'unassigned';
        }
        updates.triage_status = body.assignedEstimator ? 'assigned' : 'ready_for_assignment';
      }
    }

    // 2b. Handle Calendar Bid Due Date Update
    if (body.bidDueDate !== undefined) {
      if (!body.bidDueDate) {
        updates.bid_due_date = null;
      } else if (/^\d{4}-\d{2}-\d{2}$/.test(body.bidDueDate.trim())) {
        updates.bid_due_date = `${body.bidDueDate.trim()}T17:00:00.000Z`;
      } else {
        const parsed = new Date(body.bidDueDate);
        updates.bid_due_date = !isNaN(parsed.getTime()) ? parsed.toISOString() : null;
      }
    }

    // 2b-2. Handle Inline Bid Metadata & Due Time Edits
    if (body.projectName !== undefined) {
      updates.project_name = body.projectName ? body.projectName.trim() : null;
    }
    if (body.clientCompany !== undefined) {
      updates.client_company = body.clientCompany ? body.clientCompany.trim() : null;
    }
    if (body.clientName !== undefined) {
      updates.client_name = body.clientName ? body.clientName.trim() : null;
    }
    if (body.clientPhone !== undefined) {
      updates.client_phone = body.clientPhone ? body.clientPhone.trim() : null;
    }
    if (body.projectAddressStreet !== undefined) {
      updates.project_address_street = body.projectAddressStreet ? body.projectAddressStreet.trim() : null;
    }
    if (body.projectAddressCity !== undefined) {
      updates.project_address_city = body.projectAddressCity ? body.projectAddressCity.trim() : null;
    }
    if (body.projectAddressState !== undefined) {
      updates.project_address_state = body.projectAddressState ? body.projectAddressState.trim() : null;
    }
    if (body.projectAddressZip !== undefined) {
      updates.project_address_zip = body.projectAddressZip ? body.projectAddressZip.trim() : null;
    }
    if (body.scopeSummary !== undefined) {
      updates.scope_summary = body.scopeSummary ? body.scopeSummary.trim() : null;
    }
    if (body.bidDueTime !== undefined) {
      updates.raw_payload = {
        ...(updates.raw_payload || currentRecord.raw_payload),
        bid_due_time: body.bidDueTime ? body.bidDueTime.trim() : null,
      };
    }

    // 2c. Handle Estimator Workflow Status Update
    if (body.estimatorStatus !== undefined) {
      updates.estimator_status = body.estimatorStatus;
      if (body.estimatorStatus === 'won') {
        updates.priority = 'urgent';
      }
      if (body.estimatorStatus === 'declined') {
        updates.raw_payload = {
          ...(updates.raw_payload || currentRecord.raw_payload),
          refused_by: currentRecord.raw_payload?.assigned_estimator_name || 'Estimator',
        };
      }
    }

    // 2d. Handle Estimator Notes Update
    if (body.estimatorNotes !== undefined) {
      updates.raw_payload = {
        ...(updates.raw_payload || currentRecord.raw_payload),
        estimator_notes: body.estimatorNotes,
      };
    }

    // 2e. Handle Human Labeling Flag & Resolution (for ML dataset verification)
    if (body.duplicateResolution !== undefined) {
      updates.duplicate_resolution = body.duplicateResolution;
    }
    if (body.filterStatus !== undefined) {
      updates.filter_status = body.filterStatus;
    }
    if (body.moveToDuplicates) {
      updates.filter_status = 'archived';
      updates.duplicate_resolution = 'confirmed_duplicate';
      updates.is_flagged_duplicate = true;
      updates.triage_status = 'archived';
      updates.bid_number = null;
      updates.contract_id = null;
      updates.matched_bid_id = null;
      updates.matched_bid_number = null;
      updates.raw_payload = {
        ...(updates.raw_payload || currentRecord.raw_payload),
        calendar_confirmed_at: null,
        calendar_confirmed_by: null,
        dismissed_duplicate_at: new Date().toISOString(),
      };
    }
    if (body.restoreFromDuplicates || body.unmarkDuplicate || body.keepEmail) {
      updates.filter_status = 'inbox';
      updates.duplicate_resolution = 'marked_distinct';
      updates.is_flagged_duplicate = false;
      updates.duplicate_of_id = null;
    }
    if (body.isHumanLabeled) {
      updates.is_human_labeled = true;
      updates.human_label = body.newSticker || currentRecord.human_label || currentRecord.email_intent;
      updates.human_labeled_at = new Date().toISOString();
      updates.duplicate_resolution = 'human_verified';
      updates.raw_payload = {
        ...(updates.raw_payload || currentRecord.raw_payload),
        is_labeled: true,
        labeled_at: new Date().toISOString(),
        human_verified: true,
        human_label: body.newSticker || currentRecord.email_intent,
      };
    }

    // 2f. Handle Unlinking from Project Group (Calendar Manager Manual Intervention)
    if (body.unlinkFromGroup) {
      const newGroupId = crypto.randomUUID();
      updates.duplicate_group_id = newGroupId;
      updates.is_flagged_duplicate = false;
      updates.duplicate_of_id = null;
      updates.matched_bid_id = null;
      updates.matched_bid_number = null;
      updates.match_status = null;
      updates.match_reason = null;
      updates.duplicate_resolution = 'marked_distinct';

      // If it is an ITB or general inquiry and has no internal bid_number, assign one
      if (!currentRecord.bid_number && (currentRecord.email_intent === 'invitation_to_bid' || !body.newSticker || body.newSticker === 'ITB')) {
        const currentYear = new Date().getFullYear().toString().slice(-2);
        const { count } = await supabase
          .from('bid_requests')
          .select('id', { count: 'exact', head: true })
          .not('bid_number', 'is', null);
        const seq = (count || 0) + 1;
        updates.bid_number = `BID-${currentYear}-${seq.toString().padStart(4, '0')}`;
        updates.triage_status = 'ready_for_assignment';
      }
    }

    // 2g. Handle Unlinking or Manual Linking to a Contract and/or Bid
    const targetBidId = body.unlinkMatch ? null : (body.matchedBidId || null);
    const targetBidNum = body.unlinkMatch
      ? null
      : (body.linkToBidNumber || (body.newSticker !== 'ITB' ? body.matchedBidNumber : null));
    let resolvedParentBid: any = null;

    if (body.unlinkMatch) {
      updates.contract_id = null;
      updates.matched_bid_id = null;
      updates.matched_bid_number = null;
      updates.duplicate_of_id = null;
      updates.duplicate_group_id = null;
      updates.is_flagged_duplicate = false;
      updates.match_status = 'pending';
      updates.match_reason = null;
      updates.match_confidence = null;
    } else if ((targetBidId || targetBidNum) && !body.unlinkFromGroup) {
      let parentQuery = supabase
        .from('bid_requests')
        .select('id, contract_id, duplicate_group_id, bid_number, assigned_estimator_id, raw_payload');
      parentQuery = targetBidId
        ? parentQuery.eq('id', targetBidId)
        : parentQuery.eq('bid_number', targetBidNum);
      const { data: parentBid } = await parentQuery.maybeSingle();

      if (parentBid) {
        resolvedParentBid = parentBid;
        updates.matched_bid_id = parentBid.id;
        updates.matched_bid_number = parentBid.bid_number;
        if (parentBid.contract_id && !body.unlinkContract) {
          updates.contract_id = body.matchedContractId || parentBid.contract_id;
        } else if (body.matchedContractId && !body.unlinkContract) {
          updates.contract_id = body.matchedContractId;
        }
        updates.duplicate_group_id = parentBid.duplicate_group_id;
        updates.duplicate_of_id = parentBid.id;
        if (body.newSticker === 'Addendum / RFI' || body.linkToBidNumber) {
          updates.is_flagged_duplicate = true;
          updates.duplicate_resolution = 'confirmed_duplicate';
        }
        updates.match_status = 'confirmed';
        updates.match_reason = updates.match_reason || 'Linked to bid by Calendar Manager';

        // Propagate estimator assignment from parent bid
        if (parentBid.assigned_estimator_id || parentBid.raw_payload?.assigned_estimator_name) {
          if (parentBid.assigned_estimator_id) {
            updates.assigned_estimator_id = parentBid.assigned_estimator_id;
          }
          updates.raw_payload = {
            ...(updates.raw_payload || currentRecord.raw_payload),
            assigned_estimator_name: parentBid.raw_payload?.assigned_estimator_name,
          };
          updates.triage_status = 'assigned';
        }
      } else if (body.linkToBidNumber) {
        return NextResponse.json(
          { error: `Cannot link: Active project with Bid Number "${targetBidNum}" does not exist.` },
          { status: 400 }
        );
      }
    } else if (body.matchedContractId !== undefined && !body.unlinkContract) {
      updates.contract_id = body.matchedContractId || null;
      // Clear stale Bid links when switching to Contract-wide or another Contract without a specific Bid
      updates.matched_bid_id = null;
      updates.matched_bid_number = null;
      updates.duplicate_of_id = null;
      updates.match_status = body.matchedContractId ? 'confirmed' : 'pending';
      updates.match_reason = body.matchedContractId
        ? 'Linked to Contract by Calendar Manager'
        : null;

      if (body.matchedContractId) {
        const { data: targetContract } = await supabase
          .from('contracts')
          .select('assigned_estimator_id, assigned_estimator_name')
          .eq('id', body.matchedContractId)
          .maybeSingle();

        if (targetContract && (targetContract.assigned_estimator_id || targetContract.assigned_estimator_name)) {
          if (targetContract.assigned_estimator_id) {
            updates.assigned_estimator_id = targetContract.assigned_estimator_id;
          }
          updates.raw_payload = {
            ...(updates.raw_payload || currentRecord.raw_payload),
            assigned_estimator_name: targetContract.assigned_estimator_name,
          };
          updates.triage_status = 'assigned';
        }
      }
    }

    // 2h. Handle Accepting Revised Due Date (e.g. from Addendum)
    if (body.acceptRevisedDueDate && body.revisedDueDate) {
      const parsedDate = new Date(body.revisedDueDate);
      if (!isNaN(parsedDate.getTime())) {
        updates.bid_due_date = parsedDate.toISOString();
        updates.is_due_date_revised = false; // resolved

        // Also update parent bid due date if this is attached to a parent group!
        if (currentRecord.duplicate_group_id) {
          await supabase
            .from('bid_requests')
            .update({ bid_due_date: parsedDate.toISOString(), is_due_date_revised: false })
            .eq('duplicate_group_id', currentRecord.duplicate_group_id);
        }
      }
    }

    // 2i. Handle GC Won Prime Status Flag
    if (body.isGcWonPrime !== undefined) {
      updates.is_gc_won_prime = body.isGcWonPrime;
    }

    // 2j. Handle Google Drive Folder URL
    if (body.googleDriveFolderUrl !== undefined) {
      updates.google_drive_folder_url = body.googleDriveFolderUrl ? body.googleDriveFolderUrl.trim() : null;
    }

    // 3. Handle Sticker Reclassification & Workflow Transitions
    if (body.newSticker) {
      const sticker =
        body.newSticker === 'Addendum' ||
        body.newSticker === 'RFI/Forms' ||
        body.newSticker === 'RFI / Scope' ||
        body.newSticker === 'Scopes of Work'
          ? 'Addendum / RFI'
          : body.newSticker;

      // Authoritatively update human label flags and metadata in the database
      updates.is_human_labeled = true;
      updates.human_label = sticker;
      updates.human_labeled_at = new Date().toISOString();
      updates.duplicate_resolution = 'human_verified';
      updates.raw_payload = {
        ...(updates.raw_payload || currentRecord.raw_payload),
        is_labeled: true,
        human_verified: true,
        labeled_at: new Date().toISOString(),
        human_label: sticker,
        custom_category: sticker,
      };

      if (sticker === 'ITB') {
        // CASE A: Reclassified to ITB
        updates.email_intent = 'invitation_to_bid';
        updates.matched_bid_id = null;
        updates.matched_bid_number = null;
        updates.match_status = null;
        updates.match_reason = null;
        updates.is_flagged_duplicate = false;
        updates.duplicate_of_id = null;
        updates.filter_status = 'inbox';
        updates.triage_status = body.assignedEstimator ? 'assigned' : 'ready_for_assignment';
        updates.estimator_status = body.assignedEstimator ? 'assigned' : 'unassigned';

        // Ensure internal Contract & Contractor Bid Number exist (`BID-YY-XXXX` + `-N`)
        let targetItbContractId: string | null = !body.unlinkContract
          ? (body.contractId || currentRecord.contract_id || null)
          : null;

        if (!targetItbContractId && !body.unlinkContract) {
          const resolvedName =
            updates.project_name ||
            currentRecord.project_name ||
            currentRecord.email_subject ||
            'Untitled Project';
          const resolvedStreet = updates.project_address_street ?? currentRecord.project_address_street;
          const resolvedCity = updates.project_address_city ?? currentRecord.project_address_city;
          const resolvedState = updates.project_address_state ?? currentRecord.project_address_state;

          // Match an existing Contract for the same building/project before creating a new one
          const matchedContracts = await findMatchingContracts(supabase, {
            projectName: resolvedName,
            street: resolvedStreet,
            city: resolvedCity,
            state: resolvedState,
            limit: 1,
          });

          if (matchedContracts.length > 0 && matchedContracts[0].score >= 0.7) {
            targetItbContractId = matchedContracts[0].id;
            if (
              matchedContracts[0].assigned_estimator_name &&
              !body.assignedEstimator &&
              !currentRecord.raw_payload?.assigned_estimator_name
            ) {
              updates.triage_status = 'assigned';
              updates.estimator_status = 'assigned';
              updates.raw_payload = {
                ...(updates.raw_payload || currentRecord.raw_payload),
                assigned_estimator_name: matchedContracts[0].assigned_estimator_name,
              };
            }
          } else {
            const newContract = await createContractRecord(supabase, {
              projectName: resolvedName,
              street: resolvedStreet,
              city: resolvedCity,
              state: resolvedState,
              zip: updates.project_address_zip ?? currentRecord.project_address_zip,
              scopeSummary: updates.scope_summary ?? currentRecord.scope_summary,
              bidDueDate: updates.bid_due_date ?? currentRecord.bid_due_date,
              bidDueTime:
                updates.raw_payload?.bid_due_time ?? currentRecord.raw_payload?.bid_due_time ?? null,
              assignedEstimatorName:
                updates.raw_payload?.assigned_estimator_name ??
                currentRecord.raw_payload?.assigned_estimator_name ??
                null,
              googleDriveFolderUrl:
                updates.google_drive_folder_url ?? currentRecord.google_drive_folder_url,
              preferredContractNumber: currentRecord.bid_number || null,
            });
            targetItbContractId = newContract.id;
          }
          updates.contract_id = targetItbContractId;
        } else if (targetItbContractId && body.contractId) {
          updates.contract_id = targetItbContractId;
        }

        if (targetItbContractId) {
          const { data: targetContractRow } = await supabase
            .from('contracts')
            .select('contract_number')
            .eq('id', targetItbContractId)
            .maybeSingle();
          const alreadyMatchesTargetContract = Boolean(
            currentRecord.bid_number &&
              targetContractRow?.contract_number &&
              currentRecord.bid_number.startsWith(`${targetContractRow.contract_number}-`)
          );

          if (!alreadyMatchesTargetContract) {
            const existingSameGc = await findExistingContractorBidOnContract(
              supabase,
              targetItbContractId,
              {
                id: currentRecord.id,
                client_company: updates.client_company ?? currentRecord.client_company,
                sender_email: currentRecord.sender_email,
                sender_name: currentRecord.sender_name,
              }
            );
            if (existingSameGc) {
              updates.bid_number = null;
              updates.matched_bid_id = existingSameGc.id;
              updates.matched_bid_number = existingSameGc.bid_number;
              updates.is_flagged_duplicate = true;
            } else {
              updates.bid_number = await allocateContractBidNumber(
                supabase,
                targetItbContractId
              );
            }
          }
        } else if (body.unlinkContract) {
          updates.bid_number = null;
        }
      } else if (sticker === 'Addendum / RFI') {
        // CASE B: Reclassified to Addendum / RFI
        updates.email_intent = 'addendum_update';
        updates.filter_status = 'inbox';
        updates.triage_status = 'ready_for_assignment';
        updates.bid_number = null;

        const parentBid = resolvedParentBid;
        if (parentBid) {
          updates.matched_bid_id = parentBid.id;
          updates.matched_bid_number = parentBid.bid_number;
          if (parentBid.contract_id || body.matchedContractId) {
            updates.contract_id = body.matchedContractId || parentBid.contract_id;
          }
          updates.duplicate_group_id = parentBid.duplicate_group_id;
          updates.duplicate_of_id = parentBid.id;
          updates.is_flagged_duplicate = true;
          updates.match_status = 'confirmed';
          updates.match_reason = 'Linked to bid by Calendar Manager';

          // Inherit estimator assignment if parent bid is already assigned
          if (parentBid.assigned_estimator_id || parentBid.raw_payload?.assigned_estimator_name) {
            if (parentBid.assigned_estimator_id) {
              updates.assigned_estimator_id = parentBid.assigned_estimator_id;
            }
            updates.estimator_status = 'assigned';
            updates.triage_status = 'assigned';
            updates.raw_payload = {
              ...(updates.raw_payload || currentRecord.raw_payload),
              assigned_estimator_name: parentBid.raw_payload?.assigned_estimator_name,
              auto_dispatched: true,
              auto_dispatched_at: new Date().toISOString(),
            };
          }
        } else if (body.matchedContractId) {
          updates.contract_id = body.matchedContractId;
          updates.matched_bid_id = null;
          updates.matched_bid_number = null;
          updates.match_status = 'confirmed';
          updates.match_reason = 'Linked to Contract by Calendar Manager';
        }
      } else if (sticker === 'Date Reminder') {
        // CASE C: Reclassified to Date Reminder
        updates.email_intent = 'date_reminder';
        updates.filter_status = 'inbox';
        updates.triage_status = 'ready_for_assignment';
        updates.bid_number = null;

        const parentBid = resolvedParentBid;
        if (parentBid) {
          updates.matched_bid_id = parentBid.id;
          updates.matched_bid_number = parentBid.bid_number;
          if (parentBid.contract_id || body.matchedContractId) {
            updates.contract_id = body.matchedContractId || parentBid.contract_id;
          }
          updates.duplicate_group_id = parentBid.duplicate_group_id;
          updates.match_status = 'confirmed';
          updates.match_reason = 'Date reminder linked to bid by Calendar Manager';
          if (parentBid.assigned_estimator_id || parentBid.raw_payload?.assigned_estimator_name) {
            if (parentBid.assigned_estimator_id) {
              updates.assigned_estimator_id = parentBid.assigned_estimator_id;
            }
            updates.estimator_status = 'assigned';
            updates.triage_status = 'assigned';
          }
        } else if (body.matchedContractId) {
          updates.contract_id = body.matchedContractId;
          updates.matched_bid_id = null;
          updates.matched_bid_number = null;
          updates.match_status = 'confirmed';
        }
      } else if (sticker === 'Won' || sticker === 'Contractor Awarded') {
        // CASE D: Reclassified/Confirmed as Won
        updates.email_intent = 'bid_won';
        updates.estimator_status = 'won';
        updates.priority = 'urgent';
        updates.triage_status = 'assigned';
        updates.filter_status = 'inbox';
        updates.bid_number = null;

        const parentBid = resolvedParentBid;
        if (parentBid) {
          updates.matched_bid_id = parentBid.id;
          updates.matched_bid_number = parentBid.bid_number;
          updates.contract_id = body.matchedContractId || parentBid.contract_id || currentRecord.contract_id || null;
          updates.duplicate_group_id = parentBid.duplicate_group_id;
          updates.duplicate_of_id = parentBid.id;
          updates.match_status = 'confirmed';
          updates.match_reason = 'Won bid confirmed by Calendar Manager';

          // Mark winning contractor bid as won
          await supabase
            .from('bid_requests')
            .update({ estimator_status: 'won', priority: 'urgent' })
            .eq('id', parentBid.id);
        } else if (body.matchedContractId) {
          updates.contract_id = body.matchedContractId;
          updates.matched_bid_id = null;
          updates.matched_bid_number = null;
          updates.match_status = 'confirmed';
        }
      } else if (sticker === 'Lost') {
        // CASE E: Reclassified/Confirmed as Lost (Contract stays open until ALL contractor bids are Lost)
        updates.email_intent = 'bid_lost';
        updates.estimator_status = 'lost';
        updates.triage_status = 'archived';
        updates.bid_number = null;

        const parentBid = resolvedParentBid;
        if (parentBid) {
          updates.matched_bid_id = parentBid.id;
          updates.matched_bid_number = parentBid.bid_number;
          updates.contract_id = body.matchedContractId || parentBid.contract_id || currentRecord.contract_id || null;
          updates.duplicate_group_id = parentBid.duplicate_group_id;
          updates.match_status = 'confirmed';
          updates.match_reason = 'Lost bid confirmed by Calendar Manager';

          // Mark ONLY the attributed contractor bid as lost
          await supabase
            .from('bid_requests')
            .update({ estimator_status: 'lost' })
            .eq('id', parentBid.id);
        } else if (body.matchedContractId) {
          updates.contract_id = body.matchedContractId;
          updates.matched_bid_id = null;
          updates.matched_bid_number = null;
          updates.match_status = 'confirmed';
        }
      } else if (sticker === 'Spam') {
        // CASE F: Reclassified to Spam
        updates.email_intent = 'spam_noise';
        updates.filter_status = 'auto_filtered';
        updates.triage_status = 'archived';
        updates.matched_bid_id = null;
        updates.matched_bid_number = null;
        updates.bid_number = null;
      } else {
        // CASE G: Custom User-Defined Label (Buttons 6-9)
        updates.email_intent = 'general_inquiry';
        updates.triage_status = 'ready_for_assignment';
        updates.filter_status = 'inbox';
        updates.bid_number = null;
        updates.raw_payload = {
          ...(updates.raw_payload || currentRecord.raw_payload),
          is_labeled: true,
          human_verified: true,
          labeled_at: new Date().toISOString(),
          human_label: sticker,
          custom_category: sticker,
        };
      }
    }

    // 3b. Handle Calendar Manager Final Review Confirmation (drops email into Approved History)
    if (body.confirmCalendarReview) {
      const nowIso = new Date().toISOString();
      const confirmedLabel =
        updates.human_label ||
        body.newSticker ||
        currentRecord.human_label ||
        currentRecord.email_intent ||
        'ITB';
      updates.is_human_labeled = true;
      updates.human_label = confirmedLabel;
      updates.human_labeled_at = updates.human_labeled_at || nowIso;
      updates.duplicate_resolution = updates.duplicate_resolution || 'human_verified';
      updates.raw_payload = {
        ...(updates.raw_payload || currentRecord.raw_payload),
        is_labeled: true,
        human_verified: true,
        human_label: confirmedLabel,
        calendar_confirmed_at: nowIso,
        calendar_confirmed_by: ctx?.profile?.full_name || ctx?.profile?.email || 'Calendar Manager',
      };
    } else if (body.unconfirmCalendarReview) {
      updates.raw_payload = {
        ...(updates.raw_payload || currentRecord.raw_payload),
        calendar_confirmed_at: null,
        calendar_confirmed_by: null,
      };
    }

    if (body.unlinkContract) {
      updates.contract_id = null;
      updates.bid_number = null;
    }

    // 4. Execute update in Supabase (skip if only post-step contract attachment was requested)
    let updated: any = currentRecord;
    if (Object.keys(updates).length > 0) {
      const { data: updatedRow, error: updateError } = await supabase
        .from('bid_requests')
        .update(updates)
        .eq('id', id)
        .select()
        .single();

      if (updateError) {
        console.error('Error updating bid request:', updateError);
        return NextResponse.json(
          { error: `Failed to update bid request: ${updateError.message}`, details: updateError.message },
          { status: 500 }
        );
      }
      if (updatedRow) updated = updatedRow;
    }

    // 4b. Explicit Contract link on PATCH
    const previousContractId = currentRecord.contract_id || null;
    const isItb = body.newSticker === 'ITB' || isConfirmedItbRecord(updated);
    const alreadyHandledByCaseA =
      Boolean(body.contractId) &&
      updates.contract_id === body.contractId &&
      Boolean(updates.bid_number || updates.matched_bid_number);
    const shouldAttachContract =
      Boolean(body.contractId) &&
      !body.unlinkContract &&
      !alreadyHandledByCaseA &&
      (body.contractId !== previousContractId ||
        (isItb && !updated.bid_number && !updated.matched_bid_number));

    if (shouldAttachContract && body.contractId) {
      try {
        await attachBidToContract(supabase, {
          bidId: id,
          contractId: body.contractId,
          isItb,
        });
      } catch (attachErr: any) {
        console.error('Error attaching bid to contract:', attachErr);
        return NextResponse.json(
          {
            error: attachErr?.message || 'Failed to attach bid to contract',
            details: attachErr?.message || String(attachErr),
          },
          { status: 500 }
        );
      }
      const { data: reFetched } = await supabase
        .from('bid_requests')
        .select('*')
        .eq('id', id)
        .single();
      if (reFetched) updated = reFetched;
    } else if (body.createNewContract) {
      try {
        const newContract = await createContractRecord(supabase, {
          projectName:
            (body.projectName ?? updated.project_name ?? updated.email_subject ?? 'Untitled Project') as string,
          street: (body.projectAddressStreet ?? updated.project_address_street) || null,
          city: (body.projectAddressCity ?? updated.project_address_city) || null,
          state: (body.projectAddressState ?? updated.project_address_state) || null,
          zip: (body.projectAddressZip ?? updated.project_address_zip) || null,
          scopeSummary: (body.scopeSummary ?? updated.scope_summary) || null,
          bidDueDate: (body.bidDueDate ?? updated.bid_due_date) || null,
          bidDueTime: (body.bidDueTime ?? updated.raw_payload?.bid_due_time) || null,
          assignedEstimatorName:
            (body.assignedEstimator ?? updated.raw_payload?.assigned_estimator_name) || null,
          googleDriveFolderUrl:
            (body.googleDriveFolderUrl ?? updated.google_drive_folder_url) || null,
        });
        await attachBidToContract(supabase, {
          bidId: id,
          contractId: newContract.id,
          isItb: true,
        });
        const { data: reFetched } = await supabase
          .from('bid_requests')
          .select('*')
          .eq('id', id)
          .single();
        if (reFetched) updated = reFetched;
      } catch (createErr: any) {
        console.error('Error creating new contract:', createErr);
        return NextResponse.json(
          { error: createErr?.message || 'Failed to create new contract' },
          { status: 500 }
        );
      }
    }

    // 5. Cascade Estimator Assignment across the Contract and linked Addendums / Sibling Bids (ITB records only, or explicit non-empty estimator assignment)
    const activeContractId = updated.contract_id || null;
    const isItbRecordForCascade = body.newSticker === 'ITB' || (!body.newSticker && isConfirmedItbRecord(updated));
    const shouldCascadeEstimator =
      body.assignedEstimator !== undefined &&
      (isItbRecordForCascade || Boolean(body.assignedEstimator));

    if (shouldCascadeEstimator && activeContractId) {
      const estName =
        body.assignedEstimator &&
        body.assignedEstimator !== 'Not Bidding' &&
        body.assignedEstimator !== 'No Bid'
          ? body.assignedEstimator.trim()
          : null;
      await supabase
        .from('contracts')
        .update({
          assigned_estimator_name: estName,
          assigned_estimator_id: updates.assigned_estimator_id || null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', activeContractId);
    }

    if (
      shouldCascadeEstimator &&
      (activeContractId || currentRecord.bid_number || currentRecord.duplicate_group_id)
    ) {
      try {
        const orConditions: string[] = [];
        if (activeContractId) {
          orConditions.push(`contract_id.eq.${activeContractId}`);
        }
        if (currentRecord.bid_number) {
          orConditions.push(`matched_bid_number.eq.${currentRecord.bid_number}`);
          orConditions.push(`matched_bid_id.eq.${id}`);
        }
        if (currentRecord.duplicate_group_id) {
          orConditions.push(`duplicate_group_id.eq.${currentRecord.duplicate_group_id}`);
        }

        const { data: linkedChildren } = await supabase
          .from('bid_requests')
          .select('id, raw_payload, estimator_status')
          .neq('id', id)
          .or(orConditions.join(','));

        if (linkedChildren && linkedChildren.length > 0) {
          for (const child of linkedChildren) {
            const keepChildStatus = ['in_progress', 'quoted', 'bid_submitted', 'won', 'lost'].includes(
              child.estimator_status || ''
            );
            await supabase
              .from('bid_requests')
              .update({
                assigned_estimator_id: updates.assigned_estimator_id,
                ...(keepChildStatus ? {} : { estimator_status: updates.estimator_status }),
                triage_status: body.assignedEstimator ? 'assigned' : 'ready_for_assignment',
                raw_payload: {
                  ...(child.raw_payload || {}),
                  assigned_estimator_name: body.assignedEstimator || null,
                  auto_dispatched: Boolean(body.assignedEstimator),
                  auto_dispatched_at: body.assignedEstimator ? new Date().toISOString() : null,
                },
              })
              .eq('id', child.id);
          }
        }
      } catch (cascadeErr) {
        console.error('Error cascading estimator assignment to linked records:', cascadeErr);
      }
    }

    let createdJobResult: { job: any; created: boolean } | null = null;
    const isWonConfirmation =
      body.estimatorStatus === 'won' ||
      ((body.newSticker === 'Won' || body.newSticker === 'Contractor Awarded') &&
        Boolean(body.confirmCalendarReview || resolvedParentBid || body.matchedContractId));

    if (isWonConfirmation) {
      try {
        let winningBidRow = updated;
        if (resolvedParentBid?.id && resolvedParentBid.id !== updated.id) {
          const { data: fetchedParent } = await supabase
            .from('bid_requests')
            .select('*')
            .eq('id', resolvedParentBid.id)
            .maybeSingle();
          if (fetchedParent) {
            winningBidRow = fetchedParent;
          }
        }

        createdJobResult = await createOrSyncJobFromBid(supabase, winningBidRow, {
          ...(body.jobOverrides || {}),
          wonConfirmedBy:
            body.wonConfirmedBy ??
            body.jobOverrides?.wonConfirmedBy ??
            winningBidRow.raw_payload?.assigned_estimator_name ??
            updated.raw_payload?.assigned_estimator_name ??
            'Calendar Manager',
        });

        const winContractId = winningBidRow.contract_id || updated.contract_id || body.matchedContractId || null;
        if (winContractId) {
          await resolveContractWinLoss(supabase, {
            contractId: winContractId,
            winningBidId: winningBidRow.id,
            jobId: createdJobResult?.job?.id || null,
            quoteAmount:
              createdJobResult?.job?.quote_amount ?? body.jobOverrides?.quoteAmount ?? null,
          });
        }
      } catch (jobErr) {
        console.error('Failed to auto-create job from won bid:', jobErr);
      }
    } else {
      if (previousContractId && previousContractId !== updated.contract_id) {
        await syncContractSummary(supabase, previousContractId).catch(() => {});
      }
      if (updated.contract_id) {
        await syncContractSummary(supabase, updated.contract_id).catch(() => {});
      }
    }

    // 7. Stamp estimator notification metadata when Calendar Manager confirms an email attached to a job/contract/bid
    const isConfirmedOrAttached =
      Boolean(body.confirmCalendarReview) ||
      Boolean(updated.raw_payload?.calendar_confirmed_at) ||
      updated.match_status === 'confirmed';
    const hasLinkedTarget = Boolean(
      updated.contract_id ||
        updated.matched_bid_id ||
        updated.bid_number ||
        createdJobResult?.job?.id
    );

    if (
      isConfirmedOrAttached &&
      hasLinkedTarget &&
      (body.confirmCalendarReview ||
        body.matchedContractId ||
        body.matchedBidId ||
        body.contractId ||
        body.assignedEstimator !== undefined ||
        isWonConfirmation)
    ) {
      try {
        let linkedContract: any = null;
        if (updated.contract_id) {
          const { data: cRow } = await supabase
            .from('contracts')
            .select('id, contract_number, project_name, assigned_estimator_name, assigned_estimator_id, job_id, job_number')
            .eq('id', updated.contract_id)
            .maybeSingle();
          linkedContract = cRow;
        }

        const resolvedEstName =
          updated.raw_payload?.assigned_estimator_name ||
          linkedContract?.assigned_estimator_name ||
          resolvedParentBid?.raw_payload?.assigned_estimator_name ||
          null;
        const resolvedEstId =
          updated.assigned_estimator_id ||
          linkedContract?.assigned_estimator_id ||
          resolvedParentBid?.assigned_estimator_id ||
          null;

        const nowNotifyIso = new Date().toISOString();
        const nextPayload = {
          ...(updated.raw_payload || {}),
          ...(resolvedEstName ? { assigned_estimator_name: resolvedEstName } : {}),
          estimator_notified_at: nowNotifyIso,
          estimator_notified_by:
            ctx?.profile?.full_name || ctx?.profile?.email || 'Calendar Manager',
          notified_job_id: createdJobResult?.job?.id || linkedContract?.job_id || null,
          notified_job_number:
            createdJobResult?.job?.job_number || linkedContract?.job_number || null,
          notified_contract_number: linkedContract?.contract_number || null,
          notified_project_name:
            linkedContract?.project_name || updated.project_name || null,
        };

        const notifyUpdate: Record<string, any> = { raw_payload: nextPayload };
        if (resolvedEstId && !updated.assigned_estimator_id) {
          notifyUpdate.assigned_estimator_id = resolvedEstId;
        }

        const { data: notifiedRow } = await supabase
          .from('bid_requests')
          .update(notifyUpdate)
          .eq('id', id)
          .select()
          .single();
        if (notifiedRow) updated = notifiedRow;
      } catch (notifyErr) {
        console.error('Failed to stamp estimator notification metadata:', notifyErr);
      }
    }

    return NextResponse.json({
      success: true,
      bidRequest: updated,
      job: createdJobResult?.job ?? null,
      jobCreated: createdJobResult?.created ?? false,
    });
  } catch (err) {
    console.error('Unhandled error in PATCH /api/bid-requests/[id]:', err);
    return NextResponse.json(
      { error: 'Internal server error', details: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}

/**
 * Removes an email from the Bid Calendar Clean inbox without breaking any linked contracts/jobs.
 */
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { requireApiAuth } = await import('@/lib/auth/rbac');
  const { ctx, errorResponse } = await requireApiAuth(['admin', 'calendar_manager']);
  if (errorResponse || !ctx) return errorResponse!;

  try {
    const { id } = await params;
    const supabase = createServerSupabaseClient();

    const { data: existing, error: fetchErr } = await supabase
      .from('bid_requests')
      .select('id, raw_payload')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr || !existing) {
      return NextResponse.json({ error: 'Bid request not found' }, { status: 404 });
    }

    const nextPayload = {
      ...(existing.raw_payload && typeof existing.raw_payload === 'object' ? existing.raw_payload : {}),
      removed_from_inbox_at: new Date().toISOString(),
      removed_from_inbox_by: ctx.profile?.full_name || ctx.user.email || 'Calendar Manager',
    };

    const { error: updErr } = await supabase
      .from('bid_requests')
      .update({
        raw_payload: nextPayload,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id);

    if (updErr) {
      return NextResponse.json({ error: updErr.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, deletedFromInbox: true });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to remove email from inbox' },
      { status: 500 }
    );
  }
}
