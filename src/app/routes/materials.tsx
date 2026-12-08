import { useParams } from 'react-router';
import { StageMaterialsBuilder } from '@/components/procurement/StageMaterialsBuilder';

export default function ClientMaterialsRoute() {
  const { id } = useParams<{ id?: string }>();
  return <StageMaterialsBuilder role="homeowner" initialProjectId={id} detailBasePath="/materials" />;
}
