/*
 * Tous les sujets Hash Code, dans l'ordre. Lu par la page de resume, les visualiseurs et les tests.
 * page : adresse du visualiseur, absente tant qu'il n'existe pas ; langues : langues de cette page.
 */
(function (root, list) {
  if (typeof module === 'object' && module.exports) module.exports = list;
  else { root.HC = root.HC || {}; root.HC.catalogue = list; }
})(typeof self !== 'undefined' ? self : this, (function () {
  var GOOGLE = 'https://github.com/google/coding-competitions-archive/';
  var TIERS = 'https://github.com/pierreavn/google-hashcode-archive/tree/HEAD/archive/';

  function topic(year, round, slug, title, fr, en, extra) {
    var official = 'hashcode/hashcode_' + year + '_' + (round === 'finale' ? 'final' : 'qualification') + '_round';
    return Object.assign({
      id: year + '-' + round + '-' + slug, annee: year, manche: round, titre: title, fr: fr, en: en
    }, round === 'entrainement'
      ? { source: TIERS + year + '/practice' }
      : { enonce: GOOGLE + 'blob/main/' + official + '.pdf', donnees: GOOGLE + 'tree/main/' + official }, extra);
  }

  return [
    topic(2014, 'finale', 'street-view', 'Street View Routing',
      "R\u00e9partir des voitures dans les rues d'une ville pour en photographier le plus possible dans le temps imparti.",
      'Send a fleet of cars through the streets of a city to photograph as much of it as possible in a limited time.',
      { page: '2014-finale-street-view/index.html', langues: ['fr', 'en'] }),
    topic(2015, 'qualif', 'data-center', 'Optimize a Data Center',
      "Placer des serveurs dans les rang\u00e9es d'un centre de donn\u00e9es pour que chaque groupe r\u00e9siste \u00e0 la panne d'une rang\u00e9e.",
      'Place servers in the rows of a data center so that every pool survives the failure of any row.',
      { page: '2015-qualif-data-center/index.html', langues: ['fr', 'en'] }),
    topic(2015, 'finale', 'loon', 'Loon',
      "Faire monter et descendre des ballons au gr\u00e9 des vents pour apporter Internet aux zones vis\u00e9es.",
      'Move balloons up and down through the winds to provide Internet coverage to target cells.',
      { page: 'https://yoann-dufresne.github.io/hashcode-loon/', langues: ['fr', 'en'] }),
    topic(2016, 'qualif', 'delivery', 'Delivery',
      "Organiser les vols d'une flotte de drones, des entrep\u00f4ts aux clients, pour livrer les commandes au plus t\u00f4t.",
      'Schedule a fleet of drones between warehouses and customers to complete orders as early as possible.',
      { page: '2016-qualif-delivery/index.html', langues: ['fr', 'en'] }),
    topic(2016, 'finale', 'satellites', 'Satellites',
      "Programmer les prises de vue de satellites pour livrer les collections d'images les plus rentables.",
      'Schedule the shots of imaging satellites to deliver the most valuable image collections.',
      { page: '2016-finale-satellites/index.html', langues: ['fr', 'en'] }),
    topic(2017, 'qualif', 'videos', 'Streaming videos',
      "Choisir les vid\u00e9os \u00e0 copier dans chaque serveur de cache pour r\u00e9duire l'attente des internautes.",
      'Choose which videos to store in each cache server to cut waiting time for viewers.',
      { page: '2017-qualif-videos/index.html', langues: ['fr', 'en'] }),
    topic(2017, 'finale', 'routeurs', 'Router placement',
      "Placer des routeurs Wi-Fi dans un b\u00e2timent et les relier \u00e0 la fibre, au meilleur rapport entre couverture et co\u00fbt.",
      'Place wireless routers in a building and connect them to the fiber backbone, balancing coverage and cost.',
      { page: '2017-finale-routeurs/index.html', langues: ['fr', 'en'] }),
    topic(2018, 'qualif', 'trajets', 'Self-driving rides',
      "Attribuer des trajets r\u00e9serv\u00e9s \u00e0 des voitures autonomes pour amener les passagers \u00e0 l'heure.",
      'Assign pre-booked rides to self-driving cars so that riders arrive on time.',
      { page: '2018-qualif-trajets/index.html', langues: ['fr', 'en'] }),
    topic(2018, 'finale', 'city-plan', 'City Plan',
      "Disposer immeubles et services publics sur une grille pour que le plus d'habitants possible aient le plus de services pr\u00e8s de chez eux.",
      'Lay out residential and utility buildings on a grid so that many residents live close to many services.',
      { page: '2018-finale-city-plan/index.html', langues: ['fr', 'en'] }),
    topic(2019, 'qualif', 'photos', 'Photo slideshow',
      "Ordonner des photos en un diaporama dont les vues successives ont des points communs et des diff\u00e9rences.",
      'Order photos into a slideshow where consecutive slides share some tags and differ on others.',
      { page: '2019-qualif-photos/index.html', langues: ['fr', 'en'] }),
    topic(2019, 'finale', 'compilation', 'Compiling Google',
      "R\u00e9partir la compilation de fichiers d\u00e9pendants les uns des autres entre plusieurs serveurs, avant les \u00e9ch\u00e9ances.",
      'Spread the compilation of interdependent files over several servers and meet the deadlines.',
      { page: '2019-finale-compilation/index.html', langues: ['fr', 'en'] }),
    topic(2020, 'qualif', 'livres', 'Book scanning',
      "Choisir dans quel ordre inscrire des biblioth\u00e8ques et quels livres y num\u00e9riser.",
      'Choose in which order to sign up libraries and which of their books to scan.',
      { page: '2020-qualif-livres/index.html', langues: ['fr', 'en'] }),
    topic(2020, 'finale', 'smartphones', 'Assembling smartphones',
      "D\u00e9placer des bras robotis\u00e9s sur un plan de travail pour r\u00e9aliser des assemblages sans qu'ils se croisent.",
      'Move robotic arms around a workspace to complete assembly tasks without crossing each other.',
      { page: '2020-finale-smartphones/index.html', langues: ['fr', 'en'] }),
    topic(2021, 'qualif', 'feux', 'Traffic signaling',
      "R\u00e9gler les feux de circulation d'une ville pour que les voitures arrivent avant l'\u00e9ch\u00e9ance.",
      'Set the traffic lights of a city so that cars reach their destination before the deadline.',
      { page: '2021-qualif-feux/index.html', langues: ['fr', 'en'] }),
    topic(2021, 'finale', 'ingenierie', 'Software engineering at scale',
      "Planifier le travail d'ing\u00e9nieurs sur des services et des programmes pour livrer les fonctions les plus utiles.",
      'Schedule the work of engineers on services and binaries to launch the features users want most.',
      { page: '2021-finale-ingenierie/index.html', langues: ['fr', 'en'] }),
    topic(2022, 'qualif', 'mentorat', 'Mentorship and Teamwork',
      "Affecter des personnes \u00e0 des projets selon leurs comp\u00e9tences, qui progressent et se transmettent.",
      'Assign contributors to projects by skill, while they learn and mentor each other.',
      { page: '2022-qualif-mentorat/index.html', langues: ['fr', 'en'] }),
    topic(2022, 'finale', 'pere-noel', 'Santa Tracker',
      "Piloter le tra\u00eeneau du P\u00e8re No\u00ebl, qui acc\u00e9l\u00e8re \u00e0 la carotte et glisse sans frottement, pour livrer les cadeaux.",
      "Steer Santa's sleigh, which accelerates on carrots and glides without friction, to deliver gifts.",
      { page: '2022-finale-pere-noel/index.html', langues: ['fr', 'en'] }),
    topic(2017, 'entrainement', 'pizza', 'Pizza',
      "D\u00e9couper une pizza en parts rectangulaires avec assez de tomate et de champignon dans chacune.",
      'Cut a pizza into rectangular slices with enough tomato and mushroom in each.',
      { page: '2017-entrainement-pizza/index.html', langues: ['fr', 'en'] }),
    topic(2020, 'entrainement', 'pizza', 'More pizza',
      "Commander des pizzas pour approcher un nombre de parts sans le d\u00e9passer.",
      'Order pizzas to get as close as possible to a number of slices without exceeding it.',
      { page: '2020-entrainement-pizza/index.html', langues: ['fr', 'en'] }),
    topic(2021, 'entrainement', 'pizza', 'Even more pizza',
      "Distribuer des pizzas \u00e0 des \u00e9quipes de 2, 3 ou 4 pour varier le plus possible les ingr\u00e9dients.",
      'Hand out pizzas to teams of 2, 3 or 4 with as many different ingredients as possible.',
      { page: '2021-entrainement-pizza/index.html', langues: ['fr', 'en'] }),
    topic(2022, 'entrainement', 'pizza', 'One pizza',
      "Composer la pizza unique qui plaira au plus grand nombre de clients.",
      'Choose the ingredients of a single pizza to please as many clients as possible.',
      { page: '2022-entrainement-pizza/index.html', langues: ['fr', 'en'] })
  ];
})());
