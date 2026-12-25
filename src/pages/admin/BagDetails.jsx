import { useParams } from 'react-router-dom';
import { BagDetailsCard } from '../../components/bags/BagDetailsCard';

export default function BagDetails() {
  const { bagId } = useParams();
  return <BagDetailsCard bagId={bagId} />;
}
