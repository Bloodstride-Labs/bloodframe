"""Exercise native-only worker paths. Use the local shared library, no downloads."""
from array import array
import ctypes as c
from pathlib import Path
import random
import sys

lib = c.CDLL(str(Path(sys.argv[1]).resolve(strict=True)))
sl = [c.c_void_p, c.c_size_t]
lib.bf_join.argtypes = sl*4 + [c.c_uint32] + sl*2
lib.bf_rollup.argtypes = sl*5
lib.bf_csv_i32.argtypes = [c.c_char_p,c.c_size_t,c.c_uint32,c.c_uint8] + sl
rng = random.Random(31415)


def buf(a):
    return a.buffer_info()


def joins():
    for trial in range(120):
        n = rng.randrange(32,150)
        start = rng.choice([-2147483648, -13, 2147483647-2*n])
        right = array("i",rng.sample(range(start,start+2*n), n))
        if trial % 3 == 0:
            right[-1] = right[0]
        left = array("i",rng.choices(list(right)+[18,19,2,-7], k=75))
        good = array("B",(rng.randrange(5) != 0 for _ in left))
        work = array("i",[0])*(5*n+2)
        for mode in range(3):
            want = []
            for i,key in enumerate(left):
                hits = [j for j,v in enumerate(right) if good[i] and v==key]
                if hits and mode!=2:
                    for j in hits:
                        want.extend((i,j))
                elif not hits and mode!=0:
                    want.extend((i,-1))
            args = (*buf(left),*buf(good),*buf(right),None,0,mode,*buf(work))
            assert lib.bf_join(*args,None,0) == len(want)//2
            out = array("i",[77])*len(want)
            if want:
                assert lib.bf_join(*args,buf(out)[0],len(out)-1)==-2 and all(x==77 for x in out)
            assert lib.bf_join(*args,*buf(out)) == len(want)//2
            assert out.tolist()==want


def groups():
    n = 262149
    for skew in (False, True):
        keys = array("i", (i if skew else (i % 8192-4096)*500003 for i in range(n)))
        keys[0] = -2147483648
        keys[-1] = 2147483647
        values = array("i",(17-(i%101) for i in range(n)))
        key_valid = array("B",(i%41!=9 for i in range(n)))
        valid = array("B",(i%19!=0 for i in range(n)))
        out = array("q",[0])*(5*n)
        size = lib.bf_rollup(*buf(keys),*buf(values),*buf(key_valid),*buf(valid),*buf(out))
        expected = {}
        for i,key in enumerate(keys):
            if key_valid[i]:
                group = expected.setdefault(key,[])
                if valid[i]:
                    group.append(values[i])
        assert size==len(expected)
        for i,k in enumerate(sorted(expected)):
            v = expected[k]
            assert out[5*i:5*i+5].tolist()==[k,len(v),sum(v),min(v,default=0),max(v,default=0)]


def numeric():
    line = b'123456,"-2147483648",0\r\n'
    n = 98305
    out = array("i",[0])*(3*n)
    raw = (line*n).rstrip(b"\r\n")
    for _ in range(3):
        assert lib.bf_csv_i32(raw,len(raw),3,44,*buf(out))==n
        assert out==array("i",[123456,-2147483648,0])*n
    for i in (0,32767,32768,32769,65535,65536,n-1):
        bad = bytearray(raw)
        bad[len(line)*i] = 120
        assert lib.bf_csv_i32(bytes(bad),len(bad),3,44,*buf(out))==-1


def digits():
    out = array("i",[0])*8
    for digits in range(1,11):
        for negative in (False, True):
            for quoted in (False, True):
                for _ in range(20):
                    x = rng.randrange(10**(digits-1),min(2147483648,10**digits))
                    if negative:
                        x = -x
                    first = f'"{x}"' if quoted else str(x)
                    raw = (first+',123456789\n').encode()
                    assert lib.bf_csv_i32(raw,len(raw),2,44,*buf(out)) == 1
                    assert out[0]==x and out[1]==123456789
    # Malformed bytes in every fast-path position must reject the whole record.
    for pos in range(8):
        for value in range(256):
            if 48<=value<=57 or (pos==0 and value==45):
                continue
            raw = bytearray(b'12345678,9\n')
            raw[pos] = value
            assert lib.bf_csv_i32(bytes(raw),len(raw),2,44,*buf(out)) == -1
    print('Signed digit widths and 1,967 malformed lane checks passed')


if __name__ == "__main__":
    joins()
    groups()
    numeric()
    print("360 join cases, parallel and skewed rollups, and CSV block boundaries passed")
    digits()
