import { Home, PlusCircle, Shield, User } from 'lucide-react';

export type NavItem = {
  label: string;
  href: string;
  icon: any;
};

export const navItems: NavItem[] = [
  {
    label: 'Home',
    href: '/',
    icon: Home,
  },
  {
    label: 'Create',
    href: '/create',
    icon: PlusCircle,
  },
  {
    label: 'Admin',
    href: '/admin',
    icon: Shield,
  },
  {
    label: 'Profile',
    href: '/profile',
    icon: User,
  },
];
