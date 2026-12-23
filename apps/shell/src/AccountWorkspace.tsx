import type {ReactNode} from 'react';
import styles from './account-workspace.module.css';
export function AccountWorkspace({children}:{active:'teams'|'billing'|'organizations'|'community'|'plugins'|'security';navigate:(path:string)=>Promise<void>;children:ReactNode}){
 return <div className={styles.accountWorkspace}>{children}</div>;
}
