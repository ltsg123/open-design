import metadata from '../../package.json';

export const RELEASE_VERSION = metadata.version;
export const REPOSITORY = 'ltsg123/open-design';
export const REPOSITORY_URL = 'https://github.com/' + REPOSITORY;
export const RELEASE_HOME = REPOSITORY_URL + '/releases/latest';
export const RELEASE_API = 'https://api.github.com/repos/' + REPOSITORY + '/releases/latest';
