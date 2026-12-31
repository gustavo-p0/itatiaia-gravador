type IconName = "rotate-ccw" | "rotate-cw" | "play" | "pause" | "info" | "circle-alert" |
  "calendar" | "calendar-days" | "clock" | "loader-circle" | "chevron-down" | "chevron-up" |
  "arrow-up-right" | "arrow-left" | "audio-lines" | "selected" | "chevron-right" | "whatsapp";

export default function RadioIcon({ name, size }: { name: IconName; size: number }) {
  return (
    <svg aria-hidden="true" focusable="false" width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="dn-icon">
      <use href={`/dona-da-noite/icons.svg#${name}`} width={size} height={size} />
    </svg>
  );
}
