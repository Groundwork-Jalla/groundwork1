import { useParams } from 'react-router';
import { StageMaterialsBuilder } from '@/components/procurement/StageMaterialsBuilder';

export default function ContractorMaterialsRoute() {
  const { projectId } = useParams<{ projectId?: string }>();
  return (
    <StageMaterialsBuilder
      role="contractor"
      initialProjectId={projectId}
      detailBasePath="/work/materials"
    />
  );
}
