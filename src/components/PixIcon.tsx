import React from 'react';

interface PixIconProps {
  size?: number;
  color?: string;
}

export const PixIcon: React.FC<PixIconProps> = ({ size = 16, color = '#00BFA5' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    style={{ display: 'inline-block', flexShrink: 0 }}
  >
    <path
      d="M12 2.5L16.8 7.3L14.5 9.6L12 7.1L9.5 9.6L7.2 7.3L12 2.5ZM12 21.5L7.2 16.7L9.5 14.4L12 16.9L14.5 14.4L16.8 16.7L12 21.5ZM2.5 12L7.3 7.2L9.6 9.5L7.1 12L9.6 14.5L7.3 16.8L2.5 12ZM21.5 12L16.7 16.8L14.4 14.5L16.9 12L14.4 9.5L16.7 7.2L21.5 12Z"
      fill={color}
    />
  </svg>
);
