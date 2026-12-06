/**
 * Framework-agnostic comment GraphQL documents and normalizers (ADR-0051).
 *
 * The web admin/footer and a future mini-program must page through the same
 * comment connection; the transport stays platform-specific.
 *
 * The footer section, paragraph panel and reply popup all page through the
 * same comment connection; keeping the node fields and fetch helpers here
 * avoids two slightly different field sets drifting apart.
 */

export const COMMENT_NODE_FIELDS = `
  id
  databaseId
  parentId
  parentDatabaseId
  content
  replyCount
  subtreeCount
  author {
    node {
      name
      email
      url
      avatar { url size }
      ... on User {
        databaseId
      }
    }
  }
  date
  dateGmt
  agentPublic
  agent
  commentGeo { country province }
  blockReference { clientId snippet }
  editedAt
  historyVisibility
  historyPublic
  parent {
    node {
      ... on Comment {
        databaseId
        content
        author { node { name } }
      }
    }
  }
`;

export const OLDER_COMMENTS_QUERY = `
  query OlderComments($uri: String!, $after: String) {
    nodeByUri(uri: $uri) {
      ... on Post {
        comments(first: 50, after: $after, where: { order: DESC }) {
          pageInfo { hasNextPage hasPreviousPage startCursor endCursor }
          nodes { ${COMMENT_NODE_FIELDS} }
        }
      }
      ... on Page {
        comments(first: 50, after: $after, where: { order: DESC }) {
          pageInfo { hasNextPage hasPreviousPage startCursor endCursor }
          nodes { ${COMMENT_NODE_FIELDS} }
        }
      }
    }
  }
`;

export const NEWER_COMMENTS_QUERY = `
  query NewerComments($uri: String!, $before: String) {
    nodeByUri(uri: $uri) {
      ... on Post {
        comments(first: 50, before: $before, where: { order: ASC }) {
          pageInfo { hasNextPage hasPreviousPage startCursor endCursor }
          nodes { ${COMMENT_NODE_FIELDS} }
        }
      }
      ... on Page {
        comments(first: 50, before: $before, where: { order: ASC }) {
          pageInfo { hasNextPage hasPreviousPage startCursor endCursor }
          nodes { ${COMMENT_NODE_FIELDS} }
        }
      }
    }
  }
`;

export const LATEST_COMMENTS_QUERY = `
  query LatestComments($uri: String!) {
    nodeByUri(uri: $uri) {
      ... on Post {
        comments(first: 100, where: { order: DESC }) {
          pageInfo { hasNextPage hasPreviousPage startCursor endCursor }
          nodes { ${COMMENT_NODE_FIELDS} }
        }
      }
      ... on Page {
        comments(first: 100, where: { order: DESC }) {
          pageInfo { hasNextPage hasPreviousPage startCursor endCursor }
          nodes { ${COMMENT_NODE_FIELDS} }
        }
      }
    }
  }
`;

export const COMMENT_CHILDREN_QUERY = `
  query CommentChildren($uri: String!, $parentId: ID!, $after: String) {
    nodeByUri(uri: $uri) {
      ... on Post {
        comments(first: 100, after: $after, where: { parentIn: [$parentId], order: DESC }) {
          pageInfo { hasNextPage endCursor }
          nodes { ${COMMENT_NODE_FIELDS} }
        }
      }
      ... on Page {
        comments(first: 100, after: $after, where: { parentIn: [$parentId], order: DESC }) {
          pageInfo { hasNextPage endCursor }
          nodes { ${COMMENT_NODE_FIELDS} }
        }
      }
    }
  }
`;

export const COMMENT_BY_ID_QUERY = `
  query JumpComment($id: ID!) {
    comment(id: $id, idType: DATABASE_ID) { ${COMMENT_NODE_FIELDS} }
  }
`;
