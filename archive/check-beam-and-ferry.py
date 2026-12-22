def solid(x,y,lx,ly):
 if (x-lx)**2+(y-ly)**2<=130**2:
  x=2*x-lx
  y=2*y-ly
 return ((x<=300 or x>=380) and y>=400) or (220<=x<=460 and 280<=y<=292)
def stance(x,lx,ly):
 assert solid(x,400,lx,ly), (x,lx,ly,"feet")
 for j in range(1,93): assert not solid(x,400-j/2,lx,ly),(x,lx,ly,j)
for k in range(500,901):stance(k/2,340,520)
for i in range(270,591):
 for dx in range(-8,9):stance(min(400,(270+i)/2)+dx,i,400)
print("Static beam passage + moving support and head clearance sampled OK")
