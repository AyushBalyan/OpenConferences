import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';

const TEMPLATES = [
  {
    label: 'LaTeX template',
    href: '/icamcds-2026-latex-template.zip',
    download: 'ICAMCDS-2026 LaTeX Template.zip',
  },
  {
    label: 'Word template',
    href: '/icamcds-2026-word-template.zip',
    download: 'ICAMCDS-2026 Word Template.zip',
  },
] as const;

/** One download per manuscript format, so authors pick LaTeX or Word. */
export function ManuscriptTemplateButtons({
  size = 'default',
  variant = 'outline',
}: {
  size?: 'default' | 'sm';
  variant?: 'default' | 'outline' | 'ghost';
}) {
  return (
    <>
      {TEMPLATES.map((template) => (
        <Button key={template.href} asChild size={size} variant={variant}>
          <a href={template.href} download={template.download}>
            <Download aria-hidden="true" className="mr-2 h-4 w-4" />
            {template.label}
          </a>
        </Button>
      ))}
    </>
  );
}
