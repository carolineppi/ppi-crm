import { redirect } from 'next/navigation';

export default function LegacyCcPurchaseRedirect() {
  redirect('/forms/install-cc-purchases');
}
