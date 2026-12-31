import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { FieldFormType } from '@/lib/forms/fieldForms';

const VALID_TYPES: FieldFormType[] = [
  'field_report',
  'delivery_report',
  'field_measurement',
  'cc_purchase',
];

function isMissingTable(error: any): boolean {
  const code = String(error?.code || '');
  const msg = String(error?.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table')
  );
}

function cleanAttachments(raw: any): Array<{ filename: string; url: string; size?: number; contentType?: string }> {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((a) => a && typeof a.url === 'string' && typeof a.filename === 'string')
    .slice(0, 20)
    .map((a) => ({
      filename: String(a.filename).slice(0, 200),
      url: String(a.url),
      size: typeof a.size === 'number' ? a.size : undefined,
      contentType: typeof a.contentType === 'string' ? a.contentType : undefined,
    }));
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const formType = String(body?.formType || '').trim() as FieldFormType;

    if (!VALID_TYPES.includes(formType)) {
      return NextResponse.json({ error: 'Invalid form type.' }, { status: 400 });
    }

    const supabase = createServerSupabaseClient();
    const receiptEmail = String(body?.receiptEmail || '').trim() || null;

    let jobId: string | null = body?.jobId ? String(body.jobId).trim() : null;
    const installTicketId: string | null = body?.installTicketId
      ? String(body.installTicketId).trim()
      : null;

    // Resolve parent job_id automatically if only an install ticket was chosen
    if (!jobId && installTicketId) {
      const { data: tRow } = await supabase
        .from('install_tickets')
        .select('job_id')
        .eq('id', installTicketId)
        .maybeSingle();
      if (tRow?.job_id) jobId = tRow.job_id;
    }

    let submitterName = '';
    let submissionDate: string | null = null;
    let pmActionRequired = false;
    let data: Record<string, any> = {};

    if (formType === 'field_report') {
      submitterName = String(body?.crew || '').trim();
      submissionDate = String(body?.dateOnSite || '').trim() || null;
      const returnVisitRequired = Boolean(body?.returnVisitRequired);
      pmActionRequired = Boolean(body?.pmActionRequired);
      const notesOnJob = String(body?.notesOnJob || '').trim();
      const photos = cleanAttachments(body?.photos);

      if (!submitterName) {
        return NextResponse.json({ error: 'Crew is required.' }, { status: 400 });
      }
      if (!installTicketId && !jobId) {
        return NextResponse.json({ error: 'Job Ticket is required.' }, { status: 400 });
      }
      if (!submissionDate) {
        return NextResponse.json({ error: 'Date on Site is required.' }, { status: 400 });
      }
      if (photos.length === 0) {
        return NextResponse.json(
          { error: 'Please upload at least one photo of completed work.' },
          { status: 400 }
        );
      }

      data = {
        crew: submitterName,
        dateOnSite: submissionDate,
        returnVisitRequired,
        pmActionRequired,
        notesOnJob: notesOnJob || null,
        photos,
      };
    } else if (formType === 'delivery_report') {
      submitterName = String(body?.driver || '').trim();
      const deliveryStatus = String(body?.status || '').trim();
      const additionalDetail = String(body?.additionalDetail || '').trim();
      pmActionRequired = Boolean(body?.pmActionRequired);
      const remarks = String(body?.remarks || '').trim();
      const deliveredPhotos = cleanAttachments(body?.deliveredPhotos);
      const signedTicketPhotos = cleanAttachments(body?.signedTicketPhotos);
      const notes = String(body?.notes || '').trim();
      submissionDate = new Date().toISOString().slice(0, 10);

      if (!submitterName) {
        return NextResponse.json({ error: 'Driver is required.' }, { status: 400 });
      }
      if (!installTicketId && !jobId) {
        return NextResponse.json({ error: 'Job Ticket is required.' }, { status: 400 });
      }
      if (!deliveryStatus) {
        return NextResponse.json({ error: 'Delivery status is required.' }, { status: 400 });
      }
      if (deliveryStatus !== 'Complete' && !additionalDetail) {
        return NextResponse.json(
          { error: 'Please provide additional detail for an incomplete delivery.' },
          { status: 400 }
        );
      }
      if (pmActionRequired && !remarks) {
        return NextResponse.json(
          { error: 'Remarks are required when PM Action is required.' },
          { status: 400 }
        );
      }
      if (deliveredPhotos.length === 0) {
        return NextResponse.json(
          { error: 'Please upload a photo of the delivered material.' },
          { status: 400 }
        );
      }
      if (signedTicketPhotos.length === 0) {
        return NextResponse.json(
          { error: 'Please upload a photo of the signed delivery ticket.' },
          { status: 400 }
        );
      }

      data = {
        driver: submitterName,
        deliveryStatus,
        additionalDetail: additionalDetail || null,
        pmActionRequired,
        remarks: remarks || null,
        deliveredPhotos,
        signedTicketPhotos,
        notes: notes || null,
      };
    } else if (formType === 'field_measurement') {
      submitterName = String(body?.measurer || '').trim();
      const fieldMeasureComplete = Boolean(body?.fieldMeasureComplete);
      pmActionRequired = Boolean(body?.pmActionRequired);
      const remarks = String(body?.remarks || '').trim();
      const photos = cleanAttachments(body?.photos);
      submissionDate = new Date().toISOString().slice(0, 10);

      if (!submitterName) {
        return NextResponse.json({ error: 'Measurer is required.' }, { status: 400 });
      }
      if (!jobId) {
        return NextResponse.json({ error: 'Job is required.' }, { status: 400 });
      }
      if (pmActionRequired && !remarks) {
        return NextResponse.json(
          { error: 'Remarks are required when PM Action is required.' },
          { status: 400 }
        );
      }
      if (photos.length === 0) {
        return NextResponse.json(
          { error: 'Please upload at least one field measurement photo.' },
          { status: 400 }
        );
      }

      data = {
        measurer: submitterName,
        fieldMeasureComplete,
        pmActionRequired,
        remarks: remarks || null,
        photos,
      };
    } else if (formType === 'cc_purchase') {
      const isPmVariant = body?.variant === 'pm';
      submitterName = String(body?.purchaser || body?.employee || '').trim();
      submissionDate = String(body?.dateOfPurchase || '').trim() || null;
      const receiptTotal = Number(body?.receiptTotal);
      const category = String(body?.category || '').trim();
      const receiptPhotos = cleanAttachments(body?.receiptPhotos);

      if (isPmVariant) {
        const merchant = String(body?.merchant || '').trim();
        const comments = String(body?.comments || '').trim();
        const jobSubcategory = String(body?.jobSubcategory || '').trim();
        const shippingToWarehouse = String(body?.shippingToWarehouse || '').trim();
        const associatedWithCo = String(body?.associatedWithCo || '').trim();
        const changeOrderId = String(body?.changeOrderId || '').trim() || null;
        const changeOrderLabel = String(body?.changeOrderLabel || '').trim() || null;

        if (!submitterName) {
          return NextResponse.json({ error: 'Purchaser is required.' }, { status: 400 });
        }
        if (!merchant) {
          return NextResponse.json({ error: 'Merchant is required.' }, { status: 400 });
        }
        if (!submissionDate) {
          return NextResponse.json({ error: 'Date is required.' }, { status: 400 });
        }
        if (!Number.isFinite(receiptTotal) || receiptTotal <= 0) {
          return NextResponse.json(
            { error: 'Please enter a valid Receipt Total greater than $0.' },
            { status: 400 }
          );
        }
        if (!['Job', 'Vehicle', 'Office'].includes(category)) {
          return NextResponse.json({ error: 'Category is required.' }, { status: 400 });
        }
        if ((category === 'Vehicle' || category === 'Office') && !comments) {
          return NextResponse.json({ error: 'Comments are required.' }, { status: 400 });
        }
        if (category === 'Job') {
          if (!jobSubcategory) {
            return NextResponse.json(
              { error: 'Job Expense Subcategory is required.' },
              { status: 400 }
            );
          }
          if (!jobId) {
            return NextResponse.json({ error: 'Job is required.' }, { status: 400 });
          }
          if (jobSubcategory === 'Item(s) to Resell') {
            if (!shippingToWarehouse) {
              return NextResponse.json(
                { error: 'Shipping to PPI Warehouse? is required.' },
                { status: 400 }
              );
            }
            if (!associatedWithCo) {
              return NextResponse.json(
                { error: 'Associated with Change Order? is required.' },
                { status: 400 }
              );
            }
            if (associatedWithCo === 'Yes' && !changeOrderId) {
              return NextResponse.json(
                { error: 'Change Order is required.' },
                { status: 400 }
              );
            }
          }
        }
        if (receiptPhotos.length === 0) {
          return NextResponse.json(
            { error: 'Please upload a receipt photo or PDF.' },
            { status: 400 }
          );
        }

        data = {
          variant: 'pm',
          employee: submitterName,
          purchaser: submitterName,
          merchant,
          dateOfPurchase: submissionDate,
          receiptTotal: Math.round(receiptTotal * 100) / 100,
          category,
          comments: comments || null,
          jobSubcategory: category === 'Job' ? jobSubcategory : null,
          shippingToWarehouse:
            category === 'Job' && jobSubcategory === 'Item(s) to Resell'
              ? shippingToWarehouse
              : null,
          associatedWithCo:
            category === 'Job' && jobSubcategory === 'Item(s) to Resell'
              ? associatedWithCo
              : null,
          changeOrderId:
            category === 'Job' &&
            jobSubcategory === 'Item(s) to Resell' &&
            associatedWithCo === 'Yes'
              ? changeOrderId
              : null,
          changeOrderLabel:
            category === 'Job' &&
            jobSubcategory === 'Item(s) to Resell' &&
            associatedWithCo === 'Yes'
              ? changeOrderLabel
              : null,
          receiptPhotos,
          description:
            comments ||
            `${merchant} — ${category}${jobSubcategory ? ` (${jobSubcategory})` : ''}`,
        };
      } else {
        const isVehicle = category === 'Vehicle Related';
        const vehicle = String(body?.vehicle || '').trim();
        const odometer = String(body?.odometer || '').trim();
        const description = String(body?.description || '').trim();

        if (!submitterName) {
          return NextResponse.json({ error: 'Employee is required.' }, { status: 400 });
        }
        if (!submissionDate) {
          return NextResponse.json({ error: 'Date of Purchase is required.' }, { status: 400 });
        }
        if (!Number.isFinite(receiptTotal) || receiptTotal <= 0) {
          return NextResponse.json(
            { error: 'Please enter a valid Receipt Total greater than $0.' },
            { status: 400 }
          );
        }
        if (!category) {
          return NextResponse.json({ error: 'Category is required.' }, { status: 400 });
        }
        if (isVehicle && !vehicle) {
          return NextResponse.json(
            { error: 'Vehicle is required for Vehicle Related purchases.' },
            { status: 400 }
          );
        }
        if (isVehicle && !odometer) {
          return NextResponse.json(
            { error: 'Odometer reading is required for Vehicle Related purchases.' },
            { status: 400 }
          );
        }
        if (receiptPhotos.length === 0) {
          return NextResponse.json(
            { error: 'Please upload a photo or PDF of the receipt.' },
            { status: 400 }
          );
        }
        if (!description) {
          return NextResponse.json(
            { error: 'Please describe the purchase.' },
            { status: 400 }
          );
        }

        data = {
          employee: submitterName,
          dateOfPurchase: submissionDate,
          receiptTotal: Math.round(receiptTotal * 100) / 100,
          category,
          vehicle: isVehicle ? vehicle : null,
          odometer: isVehicle ? odometer : null,
          receiptPhotos,
          description,
        };
      }
    }

    const { data: inserted, error } = await supabase
      .from('field_form_submissions')
      .insert({
        form_type: formType,
        job_id: jobId,
        install_ticket_id: installTicketId,
        submitter_name: submitterName,
        submission_date: submissionDate,
        pm_action_required: pmActionRequired,
        receipt_email: receiptEmail,
        data,
        status: 'new',
      })
      .select('id, form_type, created_at')
      .single();

    if (error || !inserted) {
      if (isMissingTable(error)) {
        return NextResponse.json(
          {
            error:
              'Form storage is not set up yet. Ask an admin to run supabase/migrations/20261221_create_public_field_forms.sql in Supabase.',
          },
          { status: 503 }
        );
      }
      return NextResponse.json(
        { error: error?.message || 'Failed to save form submission.' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      submission: {
        id: inserted.id,
        referenceCode: inserted.id.slice(0, 8).toUpperCase(),
        formType: inserted.form_type,
        createdAt: inserted.created_at,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to submit form.' },
      { status: 500 }
    );
  }
}
