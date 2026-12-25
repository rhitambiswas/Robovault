import { useState } from 'react';
import { FileDown } from 'lucide-react';
import { Button } from '../ui';
import { useToast } from '../../context/ToastContext';
import { generateBagPdf } from '../../lib/bagPdf';

/** Download button for the colourful bag PDF report. */
export function BagPdfReport({ bagId, variant = 'primary', size = 'md', label = 'Download PDF Report' }) {
  const [loading, setLoading] = useState(false);
  const toast = useToast();

  const handleDownload = async () => {
    setLoading(true);
    try {
      await generateBagPdf(bagId);
      toast.success('Bag PDF report downloaded.');
    } catch (err) {
      console.error('Bag PDF generation failed:', err);
      toast.error('Could not generate the bag PDF report. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Button variant={variant} size={size} onClick={handleDownload} loading={loading}>
      <FileDown className="h-4 w-4" aria-hidden="true" /> {label}
    </Button>
  );
}
