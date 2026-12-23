import { InvitationArt } from './invitation-art';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Campus } from './campus';
import { CampusPanorama } from './campus-panorama';
import { ConferenceKeynote } from './conference-keynote';
import { ProcessIllustration } from './process-illustration';
import { RoleIllustration } from './role-illustrations';

describe('Campus illustrations', () => {
  const scenes = [
    <InvitationArt key="letter" scene="letter" />,
    <InvitationArt key="manuscript" scene="manuscript" />,
    <InvitationArt key="postbox" scene="postbox" />,
    <Campus key="account" planeClass={undefined} />,
    <CampusPanorama key="hero" />,
    <RoleIllustration key="organisers" role="Organisers" />,
    <RoleIllustration key="authors" role="Authors" />,
    <RoleIllustration key="reviewers" role="Reviewers" />,
    <ProcessIllustration key="submission" stage="submission" />,
    <ProcessIllustration key="review" stage="review" />,
    <ProcessIllustration key="decision" stage="decision" />,
    <ConferenceKeynote key="keynote" />,
  ].map((scene) => renderToStaticMarkup(scene));
  it('keeps the SVG IDs distinct across all scenes', () => {
    const ids = scenes.flatMap((markup) =>
      Array.from(markup.matchAll(/ id="([^"]+)"/g), (match) => match[1]),
    );
    expect(new Set(ids).size).toEqual(ids.length);
  });
  it('resolves all symbols and paint servers inside their own scene', () => {
    for (const markup of scenes) {
      const references = Array.from(
        markup.matchAll(/(?:href="|url\()#([\w-]+)/g),
        (match) => match[1],
      );
      expect(references.length).toBeGreaterThan(0);
      for (const id of new Set(references)) expect(markup).toContain('id="' + id + '"');
    }
  });
});
