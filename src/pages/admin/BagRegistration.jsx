import { useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { PageHeader, buttonClasses } from '../../components/ui';
import { BagRegistrationForm } from '../../components/bags/BagRegistrationForm';

export default function BagRegistration() {
  const navigate = useNavigate();
  return (
    <div className="space-y-5">
      <PageHeader
        title="Register New Bag"
        subtitle="Register a bag before it can hold inventory parts. A secure QR code is generated on save."
        actions={
          <button type="button" onClick={() => navigate('/admin/bags')} className={buttonClasses({ variant: 'secondary', size: 'md' })}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to Bags
          </button>
        }
      />
      <div className="mx-auto w-full max-w-3xl">
        <BagRegistrationForm onClose={() => navigate('/admin/bags')} />
      </div>
    </div>
  );
}
