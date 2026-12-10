import { WORKSPACES } from '../nav';

/** Brand row on the sign-in screens: studio name plus both business logos. */
export function AuthBrand() {
  return (
    <div className="brand" style={{ padding: 0 }}>
      <span className="brand-mark">IS</span>IDEAL STUDIO
      <span className="spacer" />
      <span className="ws-icon" data-ws="madeireira" style={{ width: 30, height: 30 }}>
        <img src={WORKSPACES.madeireira.logo} alt="Madeireira Ideal" width={30} height={30} />
      </span>
      <span className="ws-icon" data-ws="personal" style={{ width: 30, height: 30 }}>
        <img src={WORKSPACES.personal.logo} alt="Jazzbit" width={30} height={30} />
      </span>
    </div>
  );
}
