import type { Project } from '../types';
import beginner from './beginner';
import intermediate from './intermediate';
import advanced from './advanced';

export const projects: Project[] = [...beginner, ...intermediate, ...advanced];
