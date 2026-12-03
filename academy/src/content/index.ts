import type { Phase, Project, Credential } from './types';
import p1 from './phases/p1-foundations';
import p2 from './phases/p2-python';
import p3 from './phases/p3-sql-databases';
import p4 from './phases/p4-de-fundamentals';
import p5 from './phases/p5-big-data';
import p6 from './phases/p6-cloud';
import p7 from './phases/p7-modern-stack';
import p8 from './phases/p8-advanced';
import p9 from './phases/p9-career';
import { projects as projectList } from './projects';
import { credentials as credentialList } from './credentials';

export const phases: Phase[] = [p1, p2, p3, p4, p5, p6, p7, p8, p9];
export const projects: Project[] = projectList;
export const credentials: Credential[] = credentialList;
