import { Award, Bug, Crown, Feather, Flower2, KeyRound, Lamp, Leaf, Moon, Shield, Star, User } from "lucide-react";
import type { HeraldicMarkId } from "./heraldry";
import { dateLabel } from "./ui";

const heraldicIcons = { blossom: Flower2, leaf: Leaf, feather: Feather, key: KeyRound, star: Star, lantern: Lamp,
  moth: Bug, moon: Moon, crown: Crown, laurels: Award };

export function HeraldicMark({ mark }: { mark: HeraldicMarkId }) {
  const Icon = heraldicIcons[mark];
  return <span className="wp-heraldic-mark" data-mark={mark} aria-hidden="true"><Icon size={19} strokeWidth={1.5}/></span>;
}

export function ProfileAvatar({ picture, mark, isDM, initial }: {
  picture?: string; mark?: HeraldicMarkId; isDM?: boolean; initial?: string;
}) {
  if (picture) return <img className="wp-profile-avatar" src={picture} alt="" draggable={false}/>;
  if (mark) return <HeraldicMark mark={mark}/>;
  if (initial) return <div className="wp-avatar" aria-hidden="true">{initial}</div>;
  return isDM ? <Shield size={24} aria-hidden="true"/> : <User size={24} aria-hidden="true"/>;
}

export function SloeSprig() {
  return <span className="wp-sloe-sprig" aria-hidden="true"><i/><i/><i/></span>;
}

export function ChronicleDate({ date, className = "" }: { date: string; className?: string }) {
  return <time className={`wp-chronicle-date ${className}`} dateTime={date}>{dateLabel(date)}</time>;
}
