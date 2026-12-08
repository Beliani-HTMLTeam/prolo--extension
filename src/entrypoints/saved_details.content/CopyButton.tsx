import { useState } from 'react';
import { Icon } from '@iconify/react';
import styles from './CopyButton.module.scss';
import clsx from 'clsx';

interface CopyButtonProps {
  textToCopy: string;
  label?: string;
  title?: string;
  className?: string;
}

export const CopyButton = ({
  textToCopy,
  label = 'Copy ID',
  title = 'Click to copy productID',
  className,
}: CopyButtonProps) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();

    if (copied) return;

    navigator.clipboard.writeText(textToCopy).then(() => {
      setCopied(true);
      setTimeout(() => {
        setCopied(false);
      }, 1000);
    });
  };

  return (
    <button
      type="button"
      className={clsx(styles.copyBtn, copied && styles.copied, className)}
      onClick={handleCopy}
      title={title}
    >
      <Icon icon={copied ? 'mdi:check' : 'mdi:content-copy'} width="12" height="12" />
      {copied ? 'Copied!' : label}
    </button>
  );
};
