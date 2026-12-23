import {useState} from 'react';
import {createPortal} from 'react-dom';
import {UiIcon} from '@design/shared-ui';
import {Modal} from '../../editor/src/Modal';
import styles from './project-links.module.css';

type SupportCode = {label: string; file: string};
declare const __DESIGN_PROJECT_LINKS__: {sourceUrl: string; codes: SupportCode[]};

function SupportDialog({codes, close}: {codes: SupportCode[]; close: () => void}) {
  const [selected, select] = useState(codes[0]);
  const [failed, setFailed] = useState(false);
  return createPortal(
    <div className={styles.portal}><Modal label="支持界舟" close={close}>
      <div className={styles.content}>
        <header>
          <h2>支持界舟</h2>
          <button type="button" aria-label="关闭" onClick={close}><UiIcon name="close" size={18}/></button>
        </header>
        <p>如果界舟帮你完成了一份设计，欢迎请开发者喝杯咖啡。你的支持会帮助我们持续改进编辑器和插件兼容性。</p>
        {codes.length > 1 && <div className={styles.methods} role="group" aria-label="选择赞赏方式">
          {codes.map(code => <button type="button" key={code.file} aria-pressed={code.file === selected.file}
            onClick={() => { select(code); setFailed(false); }}>{code.label}</button>)}
        </div>}
        <figure aria-live="polite">
          {failed ? <span role="status">赞赏码暂时无法显示，请稍后再试。</span> : <>
            <img key={selected.file} src={__webpack_public_path__ + selected.file}
              alt={selected.label + '赞赏码'} onError={() => setFailed(true)}/>
            <figcaption>用{selected.label}扫一扫，付款前请核对收款方</figcaption>
          </>}
        </figure>
        <small>赞赏完全自愿，不影响任何功能，也不会开通付费套餐。</small>
      </div>
    </Modal></div>, document.body
  );
}

export function ProjectLinks({sidebar = false}: {sidebar?: boolean}) {
  const [open, setOpen] = useState(false);
  const {codes, sourceUrl} = __DESIGN_PROJECT_LINKS__;
  if (!sourceUrl && !codes.length) return null;
  return <span className={sidebar ? styles.sidebar : styles.links}>
    {sourceUrl && <a href={sourceUrl} target="_blank" rel="noopener noreferrer">源代码</a>}
    {codes.length > 0 && <button type="button" aria-haspopup="dialog" className={styles.support} onClick={() => setOpen(true)}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M12 21 4 13C-3 6 6-1 12 6 18-1 27 6 20 13Z"/>
      </svg>支持界舟
    </button>}
    {open && <SupportDialog codes={codes} close={() => setOpen(false)}/>}
  </span>;
}
