import { useParams } from 'react-router';
import { MaterialOfferDetailView } from '@/components/procurement/MaterialOfferDetailView';

export default function ContractorMaterialDetailRoute() {
  const { requestId } = useParams<{ requestId: string }>();
  if (!requestId) return null;
  return <MaterialOfferDetailView requestId={requestId} backPath="/work/materials" />;
}
